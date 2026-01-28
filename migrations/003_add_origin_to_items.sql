-- Migration: Add origin field to items table
-- Purpose: Track whether products are locally produced or imported (foreign)
-- Date: 2026-01-28

-- Add origin column with CHECK constraint to ensure only valid values
ALTER TABLE items 
ADD COLUMN origin TEXT DEFAULT 'local' CHECK (origin IN ('local', 'foreign'));

-- Add comment for documentation
COMMENT ON COLUMN items.origin IS 'Product origin: local (Bangladesh-produced) or foreign (imported)';

-- Create index for filtering by origin
CREATE INDEX idx_items_origin ON items(origin);

-- Drop and recreate the items_full view to include origin
-- (Cannot use CREATE OR REPLACE when changing column order)
DROP VIEW IF EXISTS items_full;

CREATE VIEW items_full AS
SELECT 
    i.id,
    i.url,
    i.variety,
    i.processing,
    i.origin,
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
