-- Supabase Schema for Market Monitor (Master Products Architecture)
-- Run this in your Supabase SQL Editor to create the tables
--
-- This schema supports:
-- - Cross-source price tracking (same product on multiple sites)
-- - Manual curation workflow (nullable master_product_id)
-- - Each variant as separate master product (Miniket 1kg vs 5kg)
-- - Strict data quality validation

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =====================
-- SOURCES TABLE
-- =====================
-- Stores information about data sources (e.g., Chaldal, Shwapno)
CREATE TABLE sources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    base_url TEXT NOT NULL,
    spider_name TEXT NOT NULL UNIQUE,  -- Maps to Scrapy spider name
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- BRANDS TABLE
-- =====================
-- Stores brand information. Use "Unbranded" for generic products.
CREATE TABLE brands (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Insert default "Unbranded" entry
INSERT INTO brands (name) VALUES ('Unbranded');

-- =====================
-- CATEGORIES TABLE
-- =====================
-- Top-level product categories
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================
-- SUBCATEGORIES TABLE
-- =====================
-- Subcategories linked to parent categories
CREATE TABLE subcategories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(name, category_id)
);

-- =====================
-- ENUMS
-- =====================
-- Standard measurement units for price normalization
CREATE TYPE base_unit_type AS ENUM ('kg', 'L', 'pcs', 'dozen', 'unit');

-- Stock status enum (saves space vs TEXT in price_history)
CREATE TYPE stock_status_type AS ENUM ('in_stock', 'out_of_stock', 'limited', 'unknown');

-- =====================
-- MASTER PRODUCTS TABLE
-- =====================
-- Canonical product definitions - the "what" being tracked
-- Each combination of brand + category + variety + processing + origin + packaging is unique
CREATE TABLE master_products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,  -- Human-readable name (e.g., "ACI Pure Miniket Rice 5kg")
    brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
    subcategory_id UUID NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
    variety TEXT,  -- e.g., "Miniket", "Basmati", "Hilsa", "Red" (NULL for generic products)
    processing TEXT,  -- e.g., "Cut", "Whole", "Filleted", "Polished" (NULL if not applicable)
    origin TEXT NOT NULL DEFAULT 'local' CHECK (origin IN ('local', 'foreign')),
    base_unit base_unit_type NOT NULL,  -- Standard unit for price comparison
    base_quantity DECIMAL(10, 3),  -- Standard package size (e.g., 5.0 for "5kg bags")
    variant_label TEXT,  -- Escape hatch for edge cases (e.g., "Premium Pack", "Economy", "Gift Box")
    barcode TEXT UNIQUE,  -- EAN/GTIN/UPC barcode for automatic cross-source matching (golden key)
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Ensure uniqueness: same product attributes = same master product
    -- variant_label allows distinguishing products that are otherwise identical in schema
    UNIQUE(brand_id, subcategory_id, variety, processing, origin, base_quantity, base_unit, variant_label)
);

-- Indexes for common queries
CREATE INDEX idx_master_products_brand ON master_products(brand_id);
CREATE INDEX idx_master_products_subcategory ON master_products(subcategory_id);
CREATE INDEX idx_master_products_origin ON master_products(origin);
CREATE INDEX idx_master_products_base_unit ON master_products(base_unit);
CREATE INDEX idx_master_products_barcode ON master_products(barcode) WHERE barcode IS NOT NULL;

-- GIN index for full-text search on product names (dashboard search)
CREATE INDEX idx_master_products_name_gin ON master_products USING GIN (to_tsvector('english', name));

-- =====================
-- SCRAPED ITEMS TABLE
-- =====================
-- Source-specific product URLs and extraction metadata
-- Links e-commerce site URLs to master products (nullable for manual curation)
CREATE TABLE scraped_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    url TEXT NOT NULL UNIQUE,  -- Product page URL on e-commerce site
    master_product_id UUID REFERENCES master_products(id) ON DELETE SET NULL,  -- Nullable: allows gradual curation
    source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    external_id TEXT,  -- Site-specific product ID (if available)
    raw_name TEXT,  -- Product name as shown on site (for debugging/validation)
    barcode TEXT,  -- EAN/GTIN from page metadata (for auto-matching to master_products)
    
    -- Normalization metadata (extracted from site or product name)
    quantity_amount DECIMAL(10, 3),  -- Numeric quantity (e.g., 5.0, 0.5, 12.0)
    quantity_unit TEXT,  -- Unit as extracted (e.g., 'kg', 'gm', 'ml', 'pcs')
    conversion_factor DECIMAL(10, 6),  -- Multiplier to convert to master base_unit (calculated on link)
    
    -- Shrinkflation detection: hash of title+quantity to detect silent changes
    -- If page shows different quantity than expected, checksum mismatch alerts for review
    content_hash TEXT,  -- MD5/SHA hash of (raw_name + quantity_amount + quantity_unit)
    
    -- Denormalized latest price (dashboard performance optimization)
    -- Updated on each price_history insert - avoids expensive DISTINCT ON queries
    latest_price DECIMAL(10, 2),
    latest_mrp DECIMAL(10, 2),
    latest_scraped_at TIMESTAMPTZ,
    
    is_active BOOLEAN DEFAULT TRUE,  -- Soft delete: set FALSE to stop scraping
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Data integrity: if linked to master product, conversion_factor MUST be set
    CONSTRAINT chk_linked_requires_conversion 
        CHECK (master_product_id IS NULL OR conversion_factor IS NOT NULL)
);

-- Indexes for scraper queries and dashboard filters
CREATE INDEX idx_scraped_items_source ON scraped_items(source_id);
CREATE INDEX idx_scraped_items_master_product ON scraped_items(master_product_id);
CREATE INDEX idx_scraped_items_is_active ON scraped_items(is_active);
CREATE INDEX idx_scraped_items_source_active ON scraped_items(source_id, is_active);  -- Composite for scraper queries
CREATE INDEX idx_scraped_items_barcode ON scraped_items(barcode) WHERE barcode IS NOT NULL;

-- GIN index for full-text search on raw product names (dashboard curation search)
CREATE INDEX idx_scraped_items_raw_name_gin ON scraped_items USING GIN (to_tsvector('english', COALESCE(raw_name, '')));

-- =====================
-- PRICE HISTORY TABLE
-- =====================
-- Time-series scraped price data
-- One row per scrape per scraped_item
CREATE TABLE price_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scraped_item_id UUID NOT NULL REFERENCES scraped_items(id) ON DELETE CASCADE,
    
    -- Price data
    price DECIMAL(10, 2) NOT NULL,  -- Current shelf price in BDT (may be discounted)
    mrp DECIMAL(10, 2) NOT NULL,  -- Maximum Retail Price (base price for inflation calc)
    -- NOTE: If on sale, price < mrp. If normal, price = mrp. No null checks needed!
    
    -- Normalized price (for comparison)
    normalized_price DECIMAL(10, 2),  -- Price per base unit (calculated from scraped_item.conversion_factor)
    -- NOTE: unit and volume removed - these are static properties of scraped_item, not per-scrape data
    
    -- Availability (ENUM saves space vs TEXT - this table grows infinitely)
    stock_status stock_status_type NOT NULL DEFAULT 'unknown',
    
    -- Timestamps
    scraped_at TIMESTAMPTZ NOT NULL,  -- When data was collected
    created_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Ensure MRP >= price (sanity check)
    CONSTRAINT chk_mrp_gte_price CHECK (mrp >= price)
);

-- Indexes for time-series queries and analytics
CREATE INDEX idx_price_history_scraped_item ON price_history(scraped_item_id);
CREATE INDEX idx_price_history_scraped_at ON price_history(scraped_at);
CREATE INDEX idx_price_history_item_date ON price_history(scraped_item_id, scraped_at);  -- Composite for trends

-- =====================
-- TRIGGER: Update denormalized latest_* columns on price_history insert
-- =====================
-- This keeps scraped_items.latest_price/mrp/scraped_at in sync for fast dashboard queries
CREATE OR REPLACE FUNCTION update_scraped_item_latest_price()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE scraped_items
    SET 
        latest_price = NEW.price,
        latest_mrp = NEW.mrp,
        latest_scraped_at = NEW.scraped_at,
        updated_at = NOW()
    WHERE id = NEW.scraped_item_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_update_latest_price
    AFTER INSERT ON price_history
    FOR EACH ROW
    EXECUTE FUNCTION update_scraped_item_latest_price();

-- =====================
-- SCRAPE LOGS TABLE
-- =====================
-- Logs scraping runs and errors
CREATE TABLE scrape_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
    item_id UUID REFERENCES scraped_items(id) ON DELETE SET NULL,
    status TEXT NOT NULL,  -- 'success', 'error', 'skipped'
    message TEXT,
    url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_scrape_logs_source_id ON scrape_logs(source_id);
CREATE INDEX idx_scrape_logs_created_at ON scrape_logs(created_at);

-- =====================
-- VIEWS FOR CONVENIENCE
-- =====================

-- Full scraped items with all relationships
CREATE VIEW scraped_items_full AS
SELECT 
    si.id,
    si.url,
    si.external_id,
    si.raw_name,
    si.barcode,
    si.quantity_amount,
    si.quantity_unit,
    si.conversion_factor,
    si.content_hash,
    si.latest_price,
    si.latest_mrp,
    si.latest_scraped_at,
    si.is_active,
    si.created_at,
    si.updated_at,
    s.name AS source_name,
    s.spider_name,
    mp.id AS master_product_id,
    mp.name AS master_product_name,
    mp.base_unit AS master_base_unit,
    mp.base_quantity AS master_base_quantity,
    mp.variant_label,
    mp.barcode AS master_barcode,
    b.name AS brand_name,
    sc.name AS subcategory_name,
    c.name AS category_name,
    mp.variety,
    mp.processing,
    mp.origin
FROM scraped_items si
JOIN sources s ON si.source_id = s.id
LEFT JOIN master_products mp ON si.master_product_id = mp.id
LEFT JOIN brands b ON mp.brand_id = b.id
LEFT JOIN subcategories sc ON mp.subcategory_id = sc.id
LEFT JOIN categories c ON sc.category_id = c.id;

-- Master product price comparison across sources
-- Uses cached columns from scraped_items for O(1) dashboard performance
CREATE VIEW master_product_prices AS
SELECT 
    mp.id AS master_product_id,
    mp.name AS product_name,
    mp.base_unit,
    mp.base_quantity,
    mp.variant_label,
    mp.barcode,
    b.name AS brand_name,
    sc.name AS subcategory_name,
    c.name AS category_name,
    si.id AS scraped_item_id,
    s.name AS source_name,
    si.latest_price AS price,
    si.latest_mrp AS mrp,
    (si.latest_price < si.latest_mrp) AS is_on_sale,
    si.latest_scraped_at AS scraped_at
FROM master_products mp
JOIN brands b ON mp.brand_id = b.id
JOIN subcategories sc ON mp.subcategory_id = sc.id
JOIN categories c ON sc.category_id = c.id
JOIN scraped_items si ON si.master_product_id = mp.id
JOIN sources s ON si.source_id = s.id
WHERE si.is_active = TRUE
ORDER BY mp.name, s.name;

-- =====================
-- COMMENTS
-- =====================

COMMENT ON TABLE master_products IS 'Canonical product definitions for cross-source tracking. Each variant (variety, processing, packaging) is a separate master product.';
COMMENT ON TABLE scraped_items IS 'Source-specific URLs with nullable master_product_id for gradual manual curation.';
COMMENT ON TABLE price_history IS 'Time-series price data. One row per scrape per scraped_item. Optimized for scale: no redundant columns.';

COMMENT ON COLUMN master_products.base_unit IS 'Standard unit for price normalization (kg, L, pcs, dozen, unit)';
COMMENT ON COLUMN master_products.base_quantity IS 'Standard package size for this product (e.g., 5.0 for 5kg bags)';
COMMENT ON COLUMN master_products.variant_label IS 'Escape hatch for edge cases where products differ in unforeseen ways (e.g., Premium vs Economy packaging)';
COMMENT ON COLUMN master_products.barcode IS 'EAN/GTIN/UPC barcode - the golden key for automatic cross-source product matching';
COMMENT ON COLUMN scraped_items.master_product_id IS 'Nullable FK allows uncurated items to be scraped while awaiting manual linking';
COMMENT ON COLUMN scraped_items.conversion_factor IS 'Multiplier to convert quantity_unit to master base_unit. E.g., if master is kg and item is 500gm, factor is 0.5. REQUIRED when linked to master.';
COMMENT ON COLUMN scraped_items.barcode IS 'EAN/GTIN scraped from page metadata - used to auto-match with master_products.barcode';
COMMENT ON COLUMN scraped_items.content_hash IS 'MD5 hash of (raw_name + quantity) for shrinkflation detection. If hash changes, quantity may have silently changed.';
COMMENT ON COLUMN scraped_items.latest_price IS 'Denormalized: updated on each scrape. Avoids slow DISTINCT ON queries for dashboard.';
COMMENT ON COLUMN scraped_items.latest_mrp IS 'Denormalized: updated on each scrape. Use for fast inflation calculations.';
COMMENT ON COLUMN scraped_items.latest_scraped_at IS 'Denormalized: timestamp of most recent scrape.';
COMMENT ON COLUMN price_history.price IS 'Current shelf price (may be discounted)';
COMMENT ON COLUMN price_history.mrp IS 'Maximum Retail Price - always filled. If on sale: price < mrp. If normal: price = mrp. Use for inflation calculations.';
COMMENT ON COLUMN price_history.normalized_price IS 'Price per base unit for cross-product comparison';
COMMENT ON COLUMN price_history.stock_status IS 'ENUM type for storage efficiency (in_stock, out_of_stock, limited, unknown)';

-- =====================
-- SAMPLE DATA (Optional - for testing)
-- =====================
-- Uncomment and run to insert sample data

-- Insert sources
-- INSERT INTO sources (name, base_url, spider_name) VALUES 
--     ('Chaldal', 'https://chaldal.com', 'chaldal'),
--     ('Shwapno', 'https://www.shwapno.com', 'shwapno');

-- Insert sample categories
-- INSERT INTO categories (name) VALUES 
--     ('Staples'),
--     ('Cooking Essentials'),
--     ('Vegetables'),
--     ('Protein');

-- Insert sample subcategories
-- INSERT INTO subcategories (name, category_id) VALUES 
--     ('Rice', (SELECT id FROM categories WHERE name = 'Staples')),
--     ('Oil', (SELECT id FROM categories WHERE name = 'Cooking Essentials')),
--     ('Onion', (SELECT id FROM categories WHERE name = 'Vegetables')),
--     ('Eggs', (SELECT id FROM categories WHERE name = 'Protein'));

-- Insert sample brands
-- INSERT INTO brands (name) VALUES 
--     ('ACI'),
--     ('Rupchanda'),
--     ('Teer');

-- Example: Create a master product
-- INSERT INTO master_products (name, brand_id, subcategory_id, variety, origin, base_unit, base_quantity)
-- VALUES (
--     'ACI Pure Miniket Rice 5kg',
--     (SELECT id FROM brands WHERE name = 'ACI'),
--     (SELECT id FROM subcategories WHERE name = 'Rice'),
--     'Miniket',
--     'local',
--     'kg',
--     5.0
-- );

-- Example: Create a scraped item (initially unmapped)
-- INSERT INTO scraped_items (url, source_id, raw_name, quantity_amount, quantity_unit, is_active)
-- VALUES (
--     'https://chaldal.com/aci-pure-miniket-rice-5kg',
--     (SELECT id FROM sources WHERE spider_name = 'chaldal'),
--     'ACI Pure Miniket Rice (Premium) - 5 kg',
--     5.0,
--     'kg',
--     TRUE
-- );
