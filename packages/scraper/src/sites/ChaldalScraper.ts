/**
 * Chaldal Spider - Scrapes product data from chaldal.com
 * Ported from Python market_monitor/spiders/chaldal_spider.py
 *
 * Parsing strategy:
 * - Product name: <h1> or [itemprop="name"]
 * - Volume: <div class="nameAndSubtext"><span>12 pcs</span>
 * - Price: <span itemprop="price" content="450">
 * - MRP: <div class="fullPrice"><span>MRP ৳ </span><span>20</span></div>
 * - Stock: <link itemprop="availability" href="...InStock">
 */

import type { Page } from "playwright";
import { extractUnitPrice, type ParsedProductData, type ScrapedItemWithRelations } from "@market-monitor/shared";
import { BaseScraper } from "../base/BaseScraper.js";

export class ChaldalScraper extends BaseScraper {
  constructor(testMode = false) {
    super({
      name: "chaldal",
      sourceName: "Chaldal",
      testMode,
      requestDelay: 2000,
      requestTimeout: 30000,
    });
  }

  async parseProduct(
    page: Page,
    _itemData: ScrapedItemWithRelations,
  ): Promise<ParsedProductData | null> {
    // Wait for product content to load
    await page.waitForSelector('[itemprop="name"], h1', { timeout: 10000 }).catch(() => {});

    // Extract product name
    const productName = await page
      .locator('[itemprop="name"]')
      .first()
      .textContent()
      .catch(() => null)
      ?? await page.locator("h1").first().textContent().catch(() => null)
      ?? await page.locator("div.name h1").first().textContent().catch(() => null);

    // Extract volume from subtext span
    const volumeText = await page
      .locator("div.nameAndSubtext span")
      .first()
      .textContent()
      .catch(() => null);

    // Extract price from schema.org microdata
    let priceValue = await page
      .locator('span[itemprop="price"]')
      .first()
      .getAttribute("content")
      .catch(() => null);

    if (!priceValue) {
      priceValue = await page
        .locator('span[itemprop="price"] span')
        .first()
        .textContent()
        .catch(() => null);
    }

    if (!priceValue) {
      console.warn(`No price found for: ${page.url()}`);
      return null;
    }

    // Check for MRP (original price) if product is on sale
    // <div class="fullPrice"><span>MRP ৳ </span><span>20</span></div>
    let originalPrice: number | undefined;
    const mrpSpans = await page.locator("div.fullPrice span").allTextContents();
    if (mrpSpans.length >= 2) {
      const fullText = mrpSpans.join("");
      if (fullText.includes("MRP")) {
        const mrpMatch = fullText.match(/MRP.*?(\d+(?:\.\d+)?)/);
        if (mrpMatch) {
          originalPrice = parseFloat(mrpMatch[1]);
        }
      }
    }

    // Extract stock status from schema.org markup
    const availability = await page
      .locator('link[itemprop="availability"]')
      .first()
      .getAttribute("href")
      .catch(() => null);

    let inStock = true;
    let stockMessage = "Available";

    if (availability) {
      if (availability.includes("InStock")) {
        inStock = true;
        stockMessage = "In Stock";
      } else if (availability.includes("OutOfStock")) {
        inStock = false;
        stockMessage = "Out of Stock";
      } else if (availability.includes("LimitedAvailability")) {
        inStock = true;
        stockMessage = "Limited Availability";
      }
    }

    // Check for limited quantity messages
    const bodyText = await page.locator("body").textContent().catch(() => "");
    if (bodyText && /Sorry.*Limited quantity available/i.test(bodyText)) {
      stockMessage = "Limited Quantity Available";
    }

    // Parse and normalize price
    const cleanPrice = parseFloat(priceValue);
    const cleanUnit = extractUnitPrice(cleanPrice, volumeText?.trim() ?? null);

    const result: ParsedProductData = {
      productName: productName?.trim() ?? null,
      rawPrice: cleanPrice,
      volume: volumeText?.trim() ?? "",
      normalizedPrice: cleanUnit.price,
      unit: cleanUnit.unit,
      inStock,
    };

    // Add stock_status for limited availability detection
    if (stockMessage.toLowerCase().includes("limited")) {
      result.stockStatus = stockMessage;
    }

    // Add original price only if on sale
    if (originalPrice != null && originalPrice > cleanPrice) {
      result.originalPrice = originalPrice;
    }

    return result;
  }
}
