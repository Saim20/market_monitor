/**
 * Base scraper class for all market monitor scrapers.
 * Handles Supabase integration, data validation, content-hash shrinkflation detection,
 * and error resilience. Ported from Python base_spider.py.
 *
 * NEVER CRASH POLICY: Errors are logged per item, scrape continues.
 */

import type { Browser, BrowserContext, Page } from "playwright";
import {
  SupabaseDB,
  generateContentHash,
  type ParsedProductData,
  type ScrapedItemWithRelations,
  type ScrapeResult,
  type ScrapeErrorDetails,
  type ScrapeRunReport,
  type PriceHistoryInsert,
  type Source,
  type StockStatusType,
} from "@market-monitor/shared";

export interface ScraperConfig {
  /** Spider name - must match sources.spider_name in DB */
  name: string;
  /** Human-readable source name */
  sourceName: string;
  /** If true, skip database writes */
  testMode?: boolean;
  /** Delay between requests in milliseconds (default: 2000) */
  requestDelay?: number;
  /** Request timeout in milliseconds (default: 30000) */
  requestTimeout?: number;
}

export abstract class BaseScraper {
  readonly name: string;
  readonly sourceName: string;
  readonly testMode: boolean;
  readonly requestDelay: number;
  readonly requestTimeout: number;

  protected db: SupabaseDB | null = null;
  protected source: Source | null = null;
  protected results: ScrapeResult[] = [];
  protected errors: ScrapeErrorDetails[] = [];

  constructor(config: ScraperConfig) {
    this.name = config.name;
    this.sourceName = config.sourceName;
    this.testMode = config.testMode ?? false;
    this.requestDelay = config.requestDelay ?? 2000;
    this.requestTimeout = config.requestTimeout ?? 30000;
  }

  /**
   * Subclasses MUST implement this method.
   * Extract product data from a loaded page.
   *
   * @returns ParsedProductData or null if extraction fails completely.
   *          Return null rather than corrupt data.
   */
  abstract parseProduct(
    page: Page,
    itemData: ScrapedItemWithRelations,
  ): Promise<ParsedProductData | null>;

  /**
   * Main entry point: run scraper against all active items for this source.
   */
  async run(browser: Browser): Promise<ScrapeRunReport> {
    const startedAt = new Date().toISOString();
    const startMs = Date.now();

    // Initialize DB
    try {
      this.db = new SupabaseDB();
    } catch (err) {
      const msg = `Failed to initialize Supabase: ${err}`;
      console.error(msg);
      return this.buildReport(startedAt, startMs);
    }

    // Get source
    this.source = await this.db.getSourceBySpiderName(this.name);
    if (!this.source) {
      console.error(`No source found in database for spider: ${this.name}`);
      return this.buildReport(startedAt, startMs);
    }

    console.log(`Starting scrape for source: ${this.source.name}`);

    // Fetch items
    const items = await this.db.getScrapedItemsBySource(this.source.id);
    if (items.length === 0) {
      console.warn(`No active scraped items found for source: ${this.source.name}`);
      return this.buildReport(startedAt, startMs);
    }

    console.log(`Found ${items.length} items to scrape`);

    // Create a fresh context for isolation
    const context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      viewport: { width: 1920, height: 1080 },
    });

    try {
      for (const item of items) {
        await this.scrapeItem(context, item);
        // Polite delay between requests
        await sleep(this.requestDelay);
      }
    } finally {
      await context.close();
    }

    return this.buildReport(startedAt, startMs);
  }

  /**
   * Scrape a single item. Never throws - all errors are caught and logged.
   */
  private async scrapeItem(
    context: BrowserContext,
    itemData: ScrapedItemWithRelations,
  ): Promise<void> {
    let url = itemData.url;

    // Validate URL
    if (!url) {
      this.logError(new Error("Empty URL"), itemData);
      return;
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      url = `https://${url}`;
    }

    const page = await context.newPage();

    try {
      // Navigate
      const response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: this.requestTimeout,
      });

      // Check HTTP status
      if (!response || (response.status() !== 200 && response.status() !== 304)) {
        throw new Error(`HTTP ${response?.status() ?? "no response"} error`);
      }

      // Call subclass parser
      const productData = await this.parseProduct(page, itemData);

      if (!productData) {
        throw new Error("No product data extracted from parseProduct()");
      }

      // DATA QUALITY VALIDATION
      if (productData.rawPrice == null || productData.normalizedPrice == null || productData.inStock == null) {
        const missing = [];
        if (productData.rawPrice == null) missing.push("rawPrice");
        if (productData.normalizedPrice == null) missing.push("normalizedPrice");
        if (productData.inStock == null) missing.push("inStock");
        throw new Error(`Incomplete product data - missing: ${missing.join(", ")}`);
      }

      if (productData.rawPrice <= 0) {
        throw new Error(`Invalid rawPrice: ${productData.rawPrice}`);
      }
      if (productData.normalizedPrice <= 0) {
        throw new Error(`Invalid normalizedPrice: ${productData.normalizedPrice}`);
      }

      // Calculate MRP (always filled per schema)
      const rawPrice = productData.rawPrice;
      const originalPrice = productData.originalPrice;
      const mrp =
        originalPrice && originalPrice > rawPrice ? originalPrice : rawPrice;

      // Convert in_stock boolean to stock_status ENUM
      let stockStatus: StockStatusType = productData.inStock
        ? "in_stock"
        : "out_of_stock";
      if (productData.stockStatus?.toLowerCase().includes("limited")) {
        stockStatus = "limited";
      }

      // Shrinkflation detection via content hash
      const newVolume = productData.volume ?? "";
      const volMatch = newVolume.match(/(\d+(?:\.\d+)?)\s*([a-zA-Z]+)/);
      const newQtyAmount = volMatch ? parseFloat(volMatch[1]) : null;
      const newQtyUnit = volMatch ? volMatch[2].toLowerCase() : null;
      const contentHash = generateContentHash(
        itemData.raw_name ?? "",
        newQtyAmount,
        newQtyUnit,
      );

      const storedHash = itemData.content_hash;
      if (storedHash && storedHash !== contentHash) {
        const alertMsg =
          `🚨 SHRINKFLATION ALERT! Content changed for: ${url}\n` +
          `   Scraped Item ID: ${itemData.id}\n` +
          `   Old hash: ${storedHash} → New hash: ${contentHash}`;
        console.warn(alertMsg);

        if (!this.testMode && this.db) {
          await this.db.logError(new Error(alertMsg), this.source!.id, itemData.id, url);
          await this.db.updateScrapedItemContentHash(itemData.id, contentHash);
        }
      } else if (!storedHash && !this.testMode && this.db) {
        // First scrape - set initial content hash
        await this.db.updateScrapedItemContentHash(itemData.id, contentHash);
      }

      // Build price history entry
      const scrapedAt = new Date().toISOString();
      const priceEntry: PriceHistoryInsert = {
        scraped_item_id: itemData.id,
        price: rawPrice,
        mrp,
        normalized_price: productData.normalizedPrice,
        stock_status: stockStatus,
        scraped_at: scrapedAt,
      };

      // Insert into database
      if (!this.testMode && this.db) {
        const result = await this.db.insertPriceHistory(priceEntry);
        if (!result) {
          throw new Error("Failed to insert price history entry");
        }
      }

      // Track success
      const isOnSale = mrp > rawPrice;
      const saleInfo = isOnSale ? ` (MRP: ৳${mrp})` : "";
      console.log(
        `✓ ${url} - ৳${rawPrice}${saleInfo} (৳${productData.normalizedPrice}/unit)`,
      );

      const mp = itemData.master_product;
      this.results.push({
        scrapedItemId: itemData.id,
        url: itemData.url,
        rawName: itemData.raw_name,
        masterProductId: mp?.id ?? null,
        masterProductName: mp?.name ?? null,
        brand: mp?.brand?.name ?? "Unbranded",
        category: mp?.subcategory?.category?.name ?? null,
        subcategory: mp?.subcategory?.name ?? null,
        price: rawPrice,
        mrp,
        normalizedPrice: productData.normalizedPrice,
        isOnSale,
        inStock: productData.inStock,
        source: this.sourceName,
        timestamp: scrapedAt,
      });
    } catch (err) {
      this.logError(err instanceof Error ? err : new Error(String(err)), itemData, url);
    } finally {
      await page.close();
    }
  }

  private logError(
    error: Error,
    itemData: ScrapedItemWithRelations,
    url?: string,
  ): void {
    const errUrl = url ?? itemData.url;
    console.error(`❌ Error scraping ${errUrl}: ${error.message}`);

    const detail: ScrapeErrorDetails = {
      type: error.constructor.name,
      message: error.message,
      stack: error.stack,
      url: errUrl,
      scrapedItemId: itemData.id,
      sourceId: this.source?.id,
      timestamp: new Date().toISOString(),
    };
    this.errors.push(detail);

    if (!this.testMode && this.db && this.source) {
      this.db.logError(error, this.source.id, itemData.id, errUrl).catch(() => {});
    }
  }

  private buildReport(startedAt: string, startMs: number): ScrapeRunReport {
    const completedAt = new Date().toISOString();
    const mode = this.testMode ? "[TEST MODE]" : "[PRODUCTION]";
    console.log(
      `\n${mode} Spider '${this.name}' completed: ${this.results.length} success, ${this.errors.length} errors`,
    );
    return {
      spider: this.name,
      startedAt,
      completedAt,
      durationMs: Date.now() - startMs,
      totalItems: this.results.length + this.errors.length,
      successCount: this.results.length,
      errorCount: this.errors.length,
      errors: this.errors,
      results: this.results,
    };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
