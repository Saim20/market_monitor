/**
 * @market-monitor/shared
 * 
 * Shared types, database client, and utilities for the Market Monitor monorepo.
 */

// Types
export * from "./types";

// Database client
export { SupabaseDB } from "./supabase/index";

// Utilities
export {
  generateContentHash,
  extractUnitPrice,
  calculateConversionFactor,
  extractQuantityFromName,
} from "./normalization";
