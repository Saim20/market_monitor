/**
 * Re-export all types from the shared package.
 * Dashboard components can import from "@/lib" as before.
 */
export type {
  Source,
  Brand,
  Category,
  Subcategory,
  MasterProduct,
  ScrapedItem,
  PriceHistory,
  ScrapeLog,
  ScrapedItemFull,
  MasterProductPrice,
  // Additional types available from shared
  PriceHistoryInsert,
  ScrapedItemInsert,
  ScrapeLogInsert,
  MasterProductInsert,
  BaseUnitType,
  StockStatusType,
  ParsedProductData,
  ScrapeErrorDetails,
  ScrapeRunReport,
  ProductAnalysis,
  AIAgentResult,
} from "@market-monitor/shared";

// Re-export database types for backward compatibility
export type { Database, Tables, TablesInsert, TablesUpdate, Enums } from "@market-monitor/shared";

