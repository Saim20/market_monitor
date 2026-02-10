/**
 * Shared type aliases derived from Supabase-generated types.
 * These are the canonical type exports for the entire monorepo.
 * 
 * Usage:
 *   import type { Source, Brand, MasterProduct } from "@market-monitor/shared/types";
 */

import type { Tables, TablesInsert, TablesUpdate, Enums } from "./database.types.js";

// Re-export database type utilities
export type { Database, Tables, TablesInsert, TablesUpdate, Enums } from "./database.types.js";

// =====================
// Table Row Types
// =====================
export type Source = Tables<"sources">;
export type Brand = Tables<"brands">;
export type Category = Tables<"categories">;
export type Subcategory = Tables<"subcategories">;
export type MasterProduct = Tables<"master_products">;
export type ScrapedItem = Tables<"scraped_items">;
export type PriceHistory = Tables<"price_history">;
export type ScrapeLog = Tables<"scrape_logs">;

// =====================
// View Types
// =====================
export type ScrapedItemFull = Tables<"scraped_items_full">;
export type MasterProductPrice = Tables<"master_product_prices">;

// =====================
// Insert Types
// =====================
export type PriceHistoryInsert = TablesInsert<"price_history">;
export type ScrapedItemInsert = TablesInsert<"scraped_items">;
export type ScrapeLogInsert = TablesInsert<"scrape_logs">;
export type MasterProductInsert = TablesInsert<"master_products">;
export type BrandInsert = TablesInsert<"brands">;
export type CategoryInsert = TablesInsert<"categories">;
export type SubcategoryInsert = TablesInsert<"subcategories">;

// =====================
// Update Types
// =====================
export type ScrapedItemUpdate = TablesUpdate<"scraped_items">;
export type MasterProductUpdate = TablesUpdate<"master_products">;

// =====================
// Enum Types
// =====================
export type BaseUnitType = Enums<"base_unit_type">;
export type StockStatusType = Enums<"stock_status_type">;

// =====================
// Scraper-Specific Types
// =====================

/** Data returned by a site-specific parser */
export interface ParsedProductData {
  productName: string | null;
  rawPrice: number;
  volume: string;
  normalizedPrice: number;
  unit: string;
  inStock: boolean;
  stockStatus?: string;
  originalPrice?: number;
  barcode?: string;
}

/** Scraped item row with nested master_product relationship */
export interface ScrapedItemWithRelations {
  id: string;
  url: string;
  external_id: string | null;
  raw_name: string | null;
  barcode: string | null;
  quantity_amount: number | null;
  quantity_unit: string | null;
  conversion_factor: number | null;
  content_hash: string | null;
  is_active: boolean | null;
  source_id: string;
  master_product: {
    id: string;
    name: string;
    variety: string | null;
    processing: string | null;
    origin: string;
    base_unit: BaseUnitType;
    base_quantity: number | null;
    brand: { id: string; name: string };
    subcategory: {
      id: string;
      name: string;
      category: { id: string; name: string };
    };
  } | null;
}

/** Structured JSON error payload for scrape_logs.error_details */
export interface ScrapeErrorDetails {
  type: string;
  message: string;
  stack?: string;
  url?: string;
  scrapedItemId?: string;
  sourceId?: string;
  timestamp: string;
  context?: Record<string, unknown>;
}

/** Result of a single item scrape */
export interface ScrapeResult {
  scrapedItemId: string;
  url: string;
  rawName: string | null;
  masterProductId: string | null;
  masterProductName: string | null;
  brand: string;
  category: string | null;
  subcategory: string | null;
  price: number;
  mrp: number;
  normalizedPrice: number;
  isOnSale: boolean;
  inStock: boolean;
  source: string;
  timestamp: string;
}

/** Summary of a scrape run */
export interface ScrapeRunReport {
  spider: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  totalItems: number;
  successCount: number;
  errorCount: number;
  errors: ScrapeErrorDetails[];
  results: ScrapeResult[];
}

/** AI Agent product analysis result */
export interface ProductAnalysis {
  brand: string;
  category: string;
  subcategory: string;
  variety: string | null;
  processing: string | null;
  origin: "local" | "foreign";
  base_unit: BaseUnitType;
  base_quantity: number;
  suggested_name: string;
}

/** AI Agent process result */
export interface AIAgentResult {
  scrapedItemId: string;
  masterProductId: string;
  createdNewMaster: boolean;
  analysis: ProductAnalysis;
  price: number;
  mrp: number;
  testMode: boolean;
  conversionFactor: number;
  quantity: string;
}
