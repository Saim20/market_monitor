-- Migration: Add processing column to items table
-- Run this in your Supabase SQL Editor to add the processing field

-- Add the processing column to items table
ALTER TABLE items ADD COLUMN IF NOT EXISTS processing TEXT;

-- Comment: processing is used for items where processing affects price
-- e.g., "Cut", "Whole", "Filleted", "Sliced" for fish

-- Update the items_full view to include the processing column
CREATE OR REPLACE VIEW items_full AS
SELECT 
    i.id,
    i.url,
    i.variety,
    i.processing,
    i.is_active,
    s.name AS source_name,
    s.spider_name,
    b.name AS brand_name,
    c.name AS category_name,
    sc.name AS subcategory_name,
    i.created_at
FROM items i
JOIN sources s ON i.source_id = s.id
JOIN brands b ON i.brand_id = b.id
JOIN subcategories sc ON i.subcategory_id = sc.id
JOIN categories c ON sc.category_id = c.id;
