/**
 * AI Agent for automated scraped item creation and linking.
 * Uses Google Gemini for product analysis and pgvector RAG for matching.
 * Ported from Python ai_agent/scraper_agent.py
 */

import { chromium } from "playwright-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import type { Browser, Page } from "playwright";
import {
  SupabaseDB,
  generateContentHash,
  calculateConversionFactor,
  extractQuantityFromName,
  type ProductAnalysis,
  type AIAgentResult,
  type ParsedProductData,
} from "@market-monitor/shared";
import { ChaldalScraper } from "@market-monitor/scraper";
import { ShwapnoScraper } from "@market-monitor/scraper";
import { GeminiClient } from "./gemini.js";
import { EmbeddingService } from "./embeddings.js";

chromium.use(StealthPlugin());

export class ScraperAgent {
  private db: SupabaseDB | null;
  private gemini: GeminiClient;
  private embeddings: EmbeddingService | null;
  readonly testMode: boolean;
  private browser: Browser | null = null;
  private requestCount = 0;
  private requestStartTime = Date.now();
  private readonly MAX_REQUESTS_PER_MINUTE = 15; // Google's free tier limit

  constructor(options?: { testMode?: boolean; apiKey?: string }) {
    this.testMode = options?.testMode ?? false;
    this.db = this.testMode ? null : new SupabaseDB();
    this.gemini = new GeminiClient(options?.apiKey);
    this.embeddings = this.db
      ? new EmbeddingService(this.db, this.gemini)
      : null;
  }

  /**
   * Wait if approaching rate limit (15 req/min for Google Gemini free tier).
   * Prevents 429 errors by proactively throttling.
   */
  private async checkRateLimit(): Promise<void> {
    const now = Date.now();
    const elapsed = now - this.requestStartTime;

    // Reset counter every minute
    if (elapsed > 60000) {
      this.requestCount = 0;
      this.requestStartTime = now;
      return;
    }

    // If approaching limit, wait
    if (this.requestCount >= this.MAX_REQUESTS_PER_MINUTE - 2) {
      const waitTime = Math.max(0, 60000 - elapsed) + 500;
      console.log(`⏸️ Rate limit approach detected. Waiting ${waitTime}ms...`);
      await new Promise((resolve) => setTimeout(resolve, waitTime));
      this.requestCount = 0;
      this.requestStartTime = Date.now();
    }

    this.requestCount++;
  }

  /**
   * Retry with exponential backoff for transient failures.
   */
  private async withRetry<T>(
    fn: () => Promise<T>,
    maxAttempts: number = 3,
  ): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;
        const isRateLimit =
          lastError.message?.includes("429") ||
          lastError.message?.includes("rate limit") ||
          lastError.message?.includes("quota");

        if (isRateLimit && attempt < maxAttempts - 1) {
          const waitMs = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
          console.warn(
            `Rate limited (attempt ${attempt + 1}/${maxAttempts}). Waiting ${waitMs}ms...`,
          );
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        } else if (attempt < maxAttempts - 1) {
          const waitMs = (attempt + 1) * 500;
          console.warn(`Request failed (attempt ${attempt + 1}/${maxAttempts}). Retrying in ${waitMs}ms...`);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }
    }

    throw new Error(
      `Request failed after ${maxAttempts} attempts: ${lastError?.message}`,
    );
  }

  /**
   * Detect which source a URL belongs to.
   */
  detectSource(url: string): string | null {
    const lower = url.toLowerCase();
    if (lower.includes("chaldal.com")) return "chaldal";
    if (lower.includes("shwapno.com")) return "shwapno";
    return null;
  }

  /**
   * Scrape product data from a URL using the appropriate spider.
   */
  async scrapeProductData(url: string): Promise<{
    source: string;
    rawName: string | null;
    rawPrice: number;
    normalizedPrice: number;
    inStock: boolean;
    volume: string;
    unit: string;
    originalPrice?: number;
    stockStatus?: string;
    barcode?: string;
  }> {
    const source = this.detectSource(url);
    if (!source) {
      throw new Error(`Unsupported URL: ${url}. Only Chaldal and Shwapno are supported.`);
    }

    // Launch browser if not already open
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      });
    }

    const context = await this.browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });

      // Create spider instance and parse
      const spider =
        source === "chaldal"
          ? new ChaldalScraper(true)
          : new ShwapnoScraper(true);

      const mockItem = {
        id: "temp",
        url,
        external_id: null,
        raw_name: null,
        barcode: null,
        quantity_amount: null,
        quantity_unit: null,
        conversion_factor: null,
        content_hash: null,
        is_active: true,
        source_id: "temp",
        master_product: null,
      };

      const productData = await spider.parseProduct(page, mockItem);
      await page.close();

      if (!productData) {
        throw new Error("Failed to extract product data from page");
      }

      return {
        source,
        rawName: productData.productName,
        rawPrice: productData.rawPrice,
        normalizedPrice: productData.normalizedPrice,
        inStock: productData.inStock,
        volume: productData.volume,
        unit: productData.unit,
        originalPrice: productData.originalPrice,
        stockStatus: productData.stockStatus,
        barcode: productData.barcode,
      };
    } finally {
      await context.close();
    }
  }

  /**
   * Fetch existing entities from database for AI context.
   */
  private async getExistingEntities(): Promise<{
    brands: string[];
    categories: string[];
    subcategoriesFormatted: string;
  }> {
    if (!this.db) {
      return {
        brands: ["ACI", "Ahmed", "Pran", "Fresh", "Radhuni", "Teer", "Chashi", "Unbranded"],
        categories: ["Staples", "Vegetables", "Protein", "Dairy", "Beverages", "Cooking Essentials", "Personal Care"],
        subcategoriesFormatted:
          "Staples: Rice, Oil, Dal, Flour\nCooking Essentials: Spices, Masala, Salt, Sugar\nProtein: Chicken, Fish, Meat\nVegetables: Onion, Potato, Tomato",
      };
    }

    try {
      const brands = await this.db.getAllBrands();
      const categories = await this.db.getAllCategories();
      const subcats = await this.db.getSubcategoriesWithCategories();

      const subcatByCat: Record<string, string[]> = {};
      for (const sc of subcats) {
        const catName = (sc as any).categories?.name ?? "Unknown";
        if (!subcatByCat[catName]) subcatByCat[catName] = [];
        subcatByCat[catName].push(sc.name);
      }

      return {
        brands: brands.map((b) => b.name),
        categories: categories.map((c) => c.name),
        subcategoriesFormatted: Object.entries(subcatByCat)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([cat, subs]) => `${cat}: ${subs.join(", ")}`)
          .join("\n"),
      };
    } catch (err) {
      console.warn("Could not fetch existing entities:", err);
      return {
        brands: ["ACI", "Ahmed", "Pran", "Fresh", "Radhuni", "Teer", "Chashi", "Unbranded"],
        categories: ["Staples", "Vegetables", "Protein", "Dairy", "Beverages", "Cooking Essentials", "Personal Care"],
        subcategoriesFormatted:
          "Staples: Rice, Oil, Dal, Flour\nCooking Essentials: Spices, Masala, Salt, Sugar",
      };
    }
  }

  /**
   * Find a matching master product using HYBRID strategy:
   * 1. Exact attribute matching (fast, free, deterministic)
   * 2. Semantic search with RAG (finds similar products)
   * 3. LLM-as-judge verification (only for top candidates)
   */
  private async findMatchingMasterProduct(
    analysis: ProductAnalysis,
  ): Promise<any | null> {
    if (!this.db) {
      console.log("NO DB: Skipping database search for master product");
      return null;
    }

    // STEP 1: Try exact deterministic matching first (fast, free, no LLM calls)
    console.log("   [Step 1/3] Trying exact attribute matching...");
    const exactMatch = await this.findExactAttributeMatch(analysis);
    if (exactMatch) {
      console.log(`   ✅ Found via exact match: ${exactMatch.name}`);
      return exactMatch;
    }
    console.log("   ℹ️ No exact match found");

    // STEP 2: Use semantic search with higher threshold (0.85 for fewer false positives)
    if (!this.embeddings) {
      console.log("   ⚠️ Embeddings not available, skipping semantic search");
      return null;
    }

    console.log("   [Step 2/3] Trying semantic search (RAG)...");
    const queryText = [
      analysis.suggested_name,
      analysis.brand,
      analysis.category,
      analysis.subcategory,
      analysis.variety,
      `${analysis.base_quantity} ${analysis.base_unit}`,
    ]
      .filter(Boolean)
      .join(" ");

    const semanticMatches = await this.embeddings.findSimilarMasterProducts(queryText, 10, 0.85);
    
    if (semanticMatches.length === 0) {
      console.log("   ℹ️ No semantic matches above 0.85 threshold");
      return null;
    }

    console.log(`   📊 Found ${semanticMatches.length} semantic matches, verifying with LLM...`);

    // STEP 3: LLM-as-judge for top 3 candidates only (minimizes API calls)
    const topCandidates = semanticMatches.slice(0, 3);
    
    for (let i = 0; i < topCandidates.length; i++) {
      const match = topCandidates[i];
      const product = await this.db.getMasterProductById(match.masterProductId);
      if (!product) continue;

      // Fetch full product with relations
      const fullProduct = await this.db.client
        .from("master_products")
        .select("*, brands(name), subcategories(name)")
        .eq("id", match.masterProductId)
        .single();

      const mp = fullProduct.data as any;
      if (!mp) continue;

      console.log(`   [${i + 1}/${topCandidates.length}] Verifying: ${mp.name} (similarity: ${match.similarity.toFixed(3)})...`);

      // Quick pre-filter: mandatory attributes must be close
      const brandMatches = mp.brands?.name?.toLowerCase() === analysis.brand.toLowerCase();
      const unitMatches = mp.base_unit === analysis.base_unit;
      const quantityMatches = Math.abs(Number(mp.base_quantity) - analysis.base_quantity) < 0.01;

      if (!brandMatches || !unitMatches || !quantityMatches) {
        console.log(`      ❌ Pre-filter failed: brand=${brandMatches}, unit=${unitMatches}, qty=${quantityMatches}`);
        continue;
      }

      // LLM-as-judge: final verification with reasoning
      await this.checkRateLimit();  // Respect rate limits
      const verification = await this.gemini.verifyProductMatch(analysis, {
        name: mp.name,
        brand: mp.brands?.name,
        base_unit: mp.base_unit,
        base_quantity: Number(mp.base_quantity),
        variety: mp.variety,
        processing: mp.processing,
      });

      console.log(`      📋 LLM verdict: ${verification.match ? "MATCH" : "NO MATCH"} (confidence: ${verification.confidence.toFixed(2)}) - ${verification.reason}`);

      if (verification.match && verification.confidence >= 0.90) {
        console.log(`   ✅ Found via LLM-verified semantic match: ${mp.name}`);
        return mp;
      }
    }

    console.log("   ❌ No verified matches found after LLM judgment");
    return null;
  }

  /**
   * Fast deterministic exact matching - no LLM calls, no embeddings.
   * Matches on: brand, subcategory, base_unit, base_quantity, variety, processing, origin.
   */
  private async findExactAttributeMatch(
    analysis: ProductAnalysis,
  ): Promise<any | null> {
    if (!this.db) return null;

    const allProducts = await this.db.getAllMasterProductsWithRelations();

    for (const product of allProducts) {
      const mp = product as any;
      
      // ALL mandatory attributes must match exactly
      if (mp.brands?.name?.toLowerCase() !== analysis.brand.toLowerCase()) continue;
      if (mp.subcategories?.name?.toLowerCase() !== analysis.subcategory.toLowerCase()) continue;
      if (mp.base_unit !== analysis.base_unit) continue;
      if (Math.abs(Number(mp.base_quantity) - analysis.base_quantity) >= 0.01) continue;
      
      // Optional fields: if analysis has them, they MUST match
      if (analysis.variety && mp.variety?.toLowerCase() !== analysis.variety.toLowerCase()) continue;
      if (analysis.processing && mp.processing?.toLowerCase() !== analysis.processing.toLowerCase()) continue;
      if ((mp.origin ?? "local") !== (analysis.origin ?? "local")) continue;

      return mp;
    }

    return null;
  }

  /**
   * Main pipeline: scrape URL, analyze, link or create master product.
   */
  async processUrl(url: string, rawNameOverride?: string): Promise<AIAgentResult> {
    console.log("=".repeat(60));
    console.log(`Processing URL: ${url}`);
    console.log(`Test Mode: ${this.testMode}`);
    console.log("=".repeat(60));

    // Step 1: Scrape
    console.log("📦 Step 1: Scraping product data...");
    const scraped = await this.scrapeProductData(url);
    console.log(`   ✓ Source: ${scraped.source}`);
    console.log(`   ✓ Price: ৳${scraped.rawPrice}`);
    console.log(`   ✓ Volume: ${scraped.volume}`);
    console.log(`   ✓ In Stock: ${scraped.inStock}`);

    // Parse quantity from volume
    let quantityAmount: number;
    let quantityUnit: string;
    const volMatch = scraped.volume.match(/([\d.]+)\s*([a-zA-Z]+)/);
    if (volMatch) {
      quantityAmount = parseFloat(volMatch[1]);
      quantityUnit = volMatch[2].toLowerCase();
    } else {
      quantityAmount = 1.0;
      quantityUnit = scraped.unit.toLowerCase();
    }

    // Smart handling: if "1 piece" but name has actual volume/weight
    let rawName = rawNameOverride ?? scraped.rawName ?? `${scraped.source} Product`;
    if (
      ["pcs", "pc", "pieces", "piece"].includes(quantityUnit) &&
      quantityAmount === 1.0
    ) {
      const trueQty = extractQuantityFromName(rawName);
      if (trueQty) {
        console.log(`   🔧 Corrected: 1 ${quantityUnit} → ${trueQty[0]} ${trueQty[1]}`);
        quantityAmount = trueQty[0];
        quantityUnit = trueQty[1];
      }
    }

    // Step 2: AI analysis
    console.log("\n🤖 Step 2: Analyzing product with AI...");
    await this.checkRateLimit();
    const context = await this.getExistingEntities();
    const analysis = await this.withRetry(
      () =>
        this.gemini.analyzeProduct(
          rawName,
          quantityAmount,
          quantityUnit,
          scraped.source,
          context,
        ),
      3,
    );
    console.log(`   ✓ Brand: ${analysis.brand}`);
    console.log(`   ✓ Category: ${analysis.category} → ${analysis.subcategory}`);
    console.log(`   ✓ Suggested name: ${analysis.suggested_name}`);

    // Step 3: Search for existing master product
    console.log("\n🔍 Step 3: Searching for matching master product...");
    let masterProduct = await this.findMatchingMasterProduct(analysis);
    let createdNew = false;

    if (masterProduct) {
      console.log(`   ✓ Found existing: ${masterProduct.name}`);
    } else {
      console.log("   ℹ No match found");
      console.log("\n🆕 Step 4: Creating new master product...");

      if (!this.testMode && this.db) {
        const brand = await this.db.getOrCreateBrand(analysis.brand);
        const category = await this.db.getOrCreateCategory(analysis.category);
        const subcategory = await this.db.getOrCreateSubcategory(
          analysis.subcategory,
          category.id,
        );

        masterProduct = await this.db.getOrCreateMasterProduct({
          name: analysis.suggested_name,
          brandId: brand.id,
          subcategoryId: subcategory.id,
          baseUnit: analysis.base_unit,
          baseQuantity: analysis.base_quantity,
          variety: analysis.variety,
          processing: analysis.processing,
          origin: analysis.origin,
        });

        // Generate embedding for new master product
        if (this.embeddings) {
          await this.embeddings.embedMasterProduct(masterProduct.id);
        }
      } else {
        masterProduct = {
          id: "test-master-product-id",
          name: analysis.suggested_name,
          base_unit: analysis.base_unit,
          base_quantity: analysis.base_quantity,
        };
      }
      createdNew = true;
      console.log(`   ✓ Created: ${masterProduct.name}`);
    }

    // Step 5: Calculate conversion factor
    const conversionFactor = calculateConversionFactor(
      quantityAmount,
      quantityUnit,
      masterProduct.base_unit,
    );
    console.log(`\n🔢 Conversion: ${conversionFactor} (${quantityAmount}${quantityUnit} → ${masterProduct.base_unit})`);

    let scrapedItemId = "test-scraped-item-id";

    if (!this.testMode && this.db) {
      // Step 6: Create scraped item
      console.log("\n💾 Creating scraped item...");
      const source = await this.db.getSourceBySpiderName(scraped.source);
      if (!source) throw new Error(`Source not found for spider: ${scraped.source}`);

      const scrapedItem = await this.db.createScrapedItem({
        url,
        source_id: source.id,
        raw_name: rawName,
        master_product_id: masterProduct.id,
        quantity_amount: quantityAmount,
        quantity_unit: quantityUnit,
        conversion_factor: conversionFactor,
        is_active: true,
        barcode: scraped.barcode ?? null,
      });

      if (!scrapedItem) throw new Error("Failed to create scraped item");
      scrapedItemId = scrapedItem.id;
      console.log(`   ✓ Scraped item created: ${scrapedItemId}`);

      // Step 7: Insert initial price history
      const mrp = scraped.originalPrice ?? scraped.rawPrice;
      await this.db.insertPriceHistory({
        scraped_item_id: scrapedItemId,
        price: scraped.rawPrice,
        mrp,
        normalized_price: scraped.normalizedPrice,
        stock_status: scraped.inStock ? "in_stock" : "out_of_stock",
        scraped_at: new Date().toISOString(),
      });
      console.log(`   ✓ Price: ৳${scraped.rawPrice} (MRP: ৳${mrp})`);

      // Step 8: Content hash
      const contentHash = generateContentHash(rawName, quantityAmount, quantityUnit);
      await this.db.updateScrapedItemContentHash(scrapedItemId, contentHash);

      // Step 9: Generate embedding for scraped item
      if (this.embeddings) {
        await this.embeddings.embedScrapedItem(scrapedItemId);
      }
    }

    console.log("\n" + "=".repeat(60));
    console.log("✅ SUCCESS! Product processed successfully");
    console.log("=".repeat(60));

    return {
      scrapedItemId,
      masterProductId: masterProduct.id,
      createdNewMaster: createdNew,
      analysis,
      price: scraped.rawPrice,
      mrp: scraped.originalPrice ?? scraped.rawPrice,
      testMode: this.testMode,
      conversionFactor,
      quantity: `${quantityAmount} ${quantityUnit}`,
    };
  }

  /**
   * Cleanup: close browser if open.
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
