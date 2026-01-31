import { Tables } from "./database.types";

// Convenient type aliases for use in components

export type Source = Tables<"sources">
export type Brand = Tables<"brands">
export type Category = Tables<"categories">
export type Subcategory = Tables<"subcategories">
export type MasterProduct = Tables<"master_products">
export type ScrapedItem = Tables<"scraped_items">
export type PriceHistory = Tables<"price_history">
export type ScrapeLog = Tables<"scrape_logs">

// View types
export type ScrapedItemFull = Tables<"scraped_items_full">
export type MasterProductPrice = Tables<"master_product_prices">

