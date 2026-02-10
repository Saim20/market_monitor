/**
 * Shwapno Spider - Scrapes product data from shwapno.com
 * Ported from Python market_monitor/spiders/shwapno_spider.py
 *
 * Parsing strategy (Next.js SSR):
 * - Data embedded in <script> tags: self.__next_f.push() JSON
 * - Price: priceValue field in escaped JSON
 * - MRP: oldPriceValue field
 * - Stock: stockAvailability field
 * - Product name: og:title meta tag (NOT script tags)
 * - Volume: 3-tier priority: UOM → "per X unit" → product name
 */

import type { Page } from "playwright";
import { extractUnitPrice, type ParsedProductData, type ScrapedItemWithRelations } from "@market-monitor/shared";
import { BaseScraper } from "../base/BaseScraper.js";

export class ShwapnoScraper extends BaseScraper {
  constructor(testMode = false) {
    super({
      name: "shwapno",
      sourceName: "Shwapno",
      testMode,
      requestDelay: 2000,
      requestTimeout: 30000,
    });
  }

  async parseProduct(
    page: Page,
    _itemData: ScrapedItemWithRelations,
  ): Promise<ParsedProductData | null> {
    // Give Next.js time to hydrate
    await page.waitForTimeout(2000);

    // Gather all script tag contents for JSON extraction
    const scriptContents = await page.locator("script").evaluateAll((scripts) =>
      scripts.map((s) => s.textContent ?? ""),
    );

    let rawPrice: number | null = null;
    let originalPrice: number | null = null;
    let stockStatusText: string | null = null;
    let unitText: string | null = null;

    for (const script of scriptContents) {
      // Search for price data
      if (rawPrice === null && script.includes("priceValue")) {
        const priceMatch = script.match(/priceValue\\":\s*([\d.]+)/);
        if (priceMatch) {
          rawPrice = parseFloat(priceMatch[1]);
        }

        const oldPriceMatch = script.match(/oldPriceValue\\":\s*([\d.]+)/);
        if (oldPriceMatch) {
          originalPrice = parseFloat(oldPriceMatch[1]);
        }
      }

      // Search for stockAvailability
      if (stockStatusText === null && script.includes("stockAvailability")) {
        const stockMatch = script.match(/stockAvailability\\":\\"([^"]+)\\"/);
        if (stockMatch) {
          stockStatusText = stockMatch[1];
        }
      }

      // Search for unit - look for product unit field near SKU/price info
      if (unitText === null && script.includes('unit\\":\\"') && script.includes('sku\\":\\"')) {
        const unitMatch =
          script.match(/\\"sku\\":\\"[^"]+\\"[^}]*\\"unit\\":\\"([^"]+)\\"/) ??
          script.match(/\\"unit\\":\\"([^"]+)\\"/);
        if (unitMatch) {
          unitText = unitMatch[1];
        }
      }

      // Break early if we have all data (except product name)
      if (rawPrice !== null && stockStatusText !== null && unitText !== null) {
        break;
      }
    }

    // Extract product name from meta tags (more reliable than script tags)
    let productName: string | null = null;

    // Try og:title: format "Shop {Product Name} at Shwapno.com"
    const ogTitle = await page
      .locator('meta[property="og:title"]')
      .first()
      .getAttribute("content")
      .catch(() => null);
    if (ogTitle) {
      const cleanTitle = ogTitle
        .replace("Shop ", "")
        .replace(" at Shwapno.com", "")
        .trim();
      if (cleanTitle) productName = cleanTitle;
    }

    // Fallback: twitter:title
    if (!productName) {
      const twitterTitle = await page
        .locator('meta[name="twitter:title"]')
        .first()
        .getAttribute("content")
        .catch(() => null);
      if (twitterTitle) {
        const cleanTitle = twitterTitle
          .replace("Shop ", "")
          .replace(" at Shwapno.com", "")
          .trim();
        if (cleanTitle) productName = cleanTitle;
      }
    }

    // Last resort: page title
    if (!productName) {
      const pageTitle = await page.title();
      if (pageTitle) {
        const cleanTitle = pageTitle
          .split("|")[0]
          .replace("Shop ", "")
          .replace(" at Shwapno.com", "")
          .trim();
        if (cleanTitle) productName = cleanTitle;
      }
    }

    if (rawPrice === null) {
      console.warn(`No price found for: ${page.url()}`);
      return null;
    }

    // Parse stock status
    let inStock = false;
    let stockStatus = stockStatusText ?? "Unknown";
    if (stockStatusText?.toLowerCase().includes("in-stock")) {
      inStock = true;
      stockStatus = "In Stock";
    } else if (stockStatusText?.toLowerCase().includes("out")) {
      stockStatus = "Out of Stock";
    }

    // Clean unit text of template placeholders
    const cleanUnitText = unitText
      ? unitText.replace(/\{[^}]*\}/g, "").trim()
      : "";

    // PRIORITY 1: UOM options (most accurate)
    let volume: string | null = null;
    let combinedVolumeText = cleanUnitText;

    for (const script of scriptContents) {
      if (script.includes("productUomOptions") && script.includes("isPreSelected")) {
        const uomMatch = script.match(
          /\\"name\\":\\"([^"]+)\\"[^}]*\\"isPreSelected\\":true/,
        );
        if (uomMatch) {
          const uomText = uomMatch[1];
          const uomVolMatch = uomText.match(
            /(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece|pc)/i,
          );
          if (uomVolMatch) {
            combinedVolumeText = `${uomVolMatch[1]} ${uomVolMatch[2]}`;
            volume = combinedVolumeText;
          }
          break;
        }
      }
    }

    // PRIORITY 2: "per X unit" from page text
    if (!volume) {
      const allText = await page.locator("body").allTextContents();
      for (const text of allText) {
        const perMatch = text.match(
          /per\s+(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece)/i,
        );
        if (perMatch) {
          combinedVolumeText = `${perMatch[1]} ${perMatch[2]}`;
          volume = combinedVolumeText;
          break;
        }
        const perSimple = text.match(
          /per\s+(kg|gm|g|l|ml|ltr|liter|pcs|piece)/i,
        );
        if (perSimple) {
          combinedVolumeText = `1 ${perSimple[1]}`;
          volume = combinedVolumeText;
          break;
        }
      }
    }

    // PRIORITY 3: Extract from product name
    if (!volume && productName) {
      const nameVolMatch = productName.match(
        /(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece)/i,
      );
      if (nameVolMatch) {
        combinedVolumeText = `${nameVolMatch[1]} ${nameVolMatch[2]}`;
        volume = combinedVolumeText;
      } else if (cleanUnitText) {
        volume = `1 ${cleanUnitText}`;
        combinedVolumeText = volume;
      }
    } else if (!volume && cleanUnitText) {
      volume = `1 ${cleanUnitText}`;
      combinedVolumeText = volume;
    }

    // Normalize price
    const cleanUnit = extractUnitPrice(rawPrice, combinedVolumeText || null);

    const result: ParsedProductData = {
      productName,
      rawPrice,
      volume: volume ?? combinedVolumeText ?? "",
      normalizedPrice: cleanUnit.price,
      unit: cleanUnit.unit,
      inStock,
    };

    // Add stock_status for limited availability
    if (stockStatus.toLowerCase().includes("limited")) {
      result.stockStatus = stockStatus;
    }

    // Add original price only if on sale
    if (originalPrice != null && originalPrice > rawPrice) {
      result.originalPrice = originalPrice;
    }

    return result;
  }
}
