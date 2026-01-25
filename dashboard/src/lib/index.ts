import { Tables } from "./database.types";

// Convenient type aliases for use in components

export type Source = Tables<"sources">
export type Brand = Tables<"brands">
export type Category = Tables<"categories">
export type Subcategory = Tables<"subcategories">
export type Item = Tables<"items">
export type DailyEntry = Tables<"daily_entries">
export type ScrapeLog = Tables<"scrape_logs">
export type ItemFull = Tables<"items_full">
export type LatestPrice = Tables<"latest_prices">

