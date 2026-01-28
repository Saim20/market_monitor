-- Migration: Add sale price tracking fields to daily_entries
-- Date: 2026-01-28
-- Description: Adds columns to track if product is on sale and its original price

ALTER TABLE daily_entries
ADD COLUMN is_on_sale BOOLEAN DEFAULT FALSE,
ADD COLUMN original_price DECIMAL(10, 2);

COMMENT ON COLUMN daily_entries.is_on_sale IS 'Whether the product is currently on sale/discount';
COMMENT ON COLUMN daily_entries.original_price IS 'Original price before discount (only set when is_on_sale=true)';
