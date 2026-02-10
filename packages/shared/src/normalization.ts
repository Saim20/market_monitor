/**
 * Normalization utilities for price and unit conversion.
 * Ported from Python market_monitor/utils/normalization.py
 */

import { createHash } from "crypto";

/**
 * Generate MD5 hash for shrinkflation detection.
 * 
 * Stored in scraped_items.content_hash and compared on each scrape.
 * If the hash changes, it indicates the product content has changed,
 * which may indicate shrinkflation (same price, less quantity).
 */
export function generateContentHash(
  rawName: string,
  quantityAmount: number | string | null,
  quantityUnit: string | null,
): string {
  const nameStr = String(rawName ?? "");
  const amountStr = String(quantityAmount ?? "");
  const unitStr = String(quantityUnit ?? "");
  const contentString = `${nameStr}${amountStr}${unitStr}`;
  return createHash("md5").update(contentString, "utf-8").digest("hex");
}

/**
 * Normalize price to standard units (per kg, per L, per piece).
 * Converts all weights to kg and volumes to liters for comparison.
 */
export function extractUnitPrice(
  price: number,
  volumeText: string | null,
): { price: number; unit: string } {
  if (!volumeText) {
    return { price, unit: "unit" };
  }

  // Clean up template placeholders
  const cleaned = volumeText.replace(/\{[^}]*\}/g, "").trim();

  // Regex to find quantity and unit (e.g., "5" and "kg")
  const match = cleaned.match(/(\d*\.?\d+)\s*([a-zA-Z]+)/);
  if (!match) {
    const lower = cleaned.toLowerCase();
    if (["piece", "pcs", "pc", "per"].some((w) => lower.includes(w))) {
      return { price, unit: "pcs" };
    }
    return { price, unit: "unit" };
  }

  const qty = parseFloat(match[1]);
  const unit = match[2].toLowerCase();

  if (unit === "kg") {
    return { price: round2(price / qty), unit: "kg" };
  }
  if (["l", "litre", "liter", "ltr"].includes(unit)) {
    return { price: round2(price / qty), unit: "L" };
  }
  if (["gm", "g"].includes(unit)) {
    const qtyKg = qty / 1000;
    return { price: round2(price / qtyKg), unit: "kg" };
  }
  if (unit === "ml") {
    const qtyL = qty / 1000;
    return { price: round2(price / qtyL), unit: "L" };
  }
  if (["pcs", "pc", "piece", "per"].includes(unit)) {
    return { price: round2(price / qty), unit: "pcs" };
  }

  return { price, unit: "unit" };
}

/**
 * Calculate conversion factor from item quantity to master base unit.
 * Returns the MULTIPLIER to convert the quantity.
 * 
 * Examples:
 * - 500gm → kg: returns 0.5
 * - 750ml → L: returns 0.75
 * - 1kg → kg: returns 1.0
 */
export function calculateConversionFactor(
  quantityAmount: number,
  quantityUnit: string,
  baseUnit: string,
): number {
  const qUnit = quantityUnit.toLowerCase();
  const bUnit = baseUnit.toLowerCase();

  // Weight → kg
  if (["gm", "g", "gram", "grams"].includes(qUnit) && bUnit === "kg") {
    return quantityAmount / 1000;
  }
  // Volume → L
  if (["ml", "milliliter", "milliliters"].includes(qUnit) && bUnit === "l") {
    return quantityAmount / 1000;
  }
  // Same unit families
  if (["l", "ltr", "litre", "liter"].includes(qUnit) && bUnit === "l") {
    return quantityAmount;
  }
  if (["kg", "kilogram", "kilograms"].includes(qUnit) && bUnit === "kg") {
    return quantityAmount;
  }
  if (["pcs", "pc", "pieces", "piece"].includes(qUnit) && bUnit === "pcs") {
    return quantityAmount;
  }
  // Fallback
  if (qUnit === bUnit) {
    return quantityAmount;
  }

  return quantityAmount;
}

/**
 * Try to extract volume/weight from a product name when the site reports "1 piece".
 * Returns [amount, unit] or null.
 */
export function extractQuantityFromName(
  rawName: string,
): [number, string] | null {
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|liter)/i, // Liquids
    /(\d+(?:\.\d+)?)\s*(gm|g|gram|kg|kilogram)/i, // Weights
    /(\d+(?:\.\d+)?)\s*(pcs|pc|pieces|piece)/i, // Pieces
  ];

  for (const pattern of patterns) {
    const match = rawName.match(pattern);
    if (match) {
      return [parseFloat(match[1]), match[2].toLowerCase()];
    }
  }

  return null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
