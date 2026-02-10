/**
 * @market-monitor/shared
 * 
 * Shared types, database client, and utilities for the Market Monitor monorepo.
 */

// Types
export * from "./types.js";

// Database client
export { SupabaseDB } from "./supabase/index.js";

// Utilities
export {
  generateContentHash,
  extractUnitPrice,
  calculateConversionFactor,
  extractQuantityFromName,
} from "./normalization.js";
