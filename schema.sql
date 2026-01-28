-- Supabase Schema for Market Monitor
-- Run this in your Supabase SQL Editor to create the tables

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
-- ITEMS TABLE
-- =====================
-- Products to be scraped, linked to source, brand, and subcategory
CREATE TABLE items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    url TEXT NOT NULL UNIQUE,
    variety TEXT,  -- e.g., "Miniket", "Red", "Brown", or fish name like "Hilsa", "Rohu"
    processing TEXT,  -- e.g., "Cut", "Whole", "Filleted", "Sliced" - for items where processing affects price
    origin TEXT DEFAULT 'local' CHECK (origin IN ('local', 'foreign')),  -- Product origin: local (Bangladesh-produced) or foreign (imported)
    source_id UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
    subcategory_id UUID NOT NULL REFERENCES subcategories(id) ON DELETE RESTRICT,
    is_active BOOLEAN DEFAULT TRUE,  -- Soft disable items without deleting
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for faster lookups by source
CREATE INDEX idx_items_source_id ON items(source_id);
CREATE INDEX idx_items_is_active ON items(is_active);
CREATE INDEX idx_items_origin ON items(origin);

-- =====================
-- DAILY ENTRIES TABLE
-- =====================
-- Stores scraped price data for each item
CREATE TABLE daily_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    raw_price DECIMAL(10, 2),
    volume TEXT,
    normalized_price DECIMAL(10, 2),
    unit TEXT,
    in_stock BOOLEAN,
    stock_status TEXT,
    scraped_at TIMESTAMPTZ NOT NULL,  -- When the data was actually scraped
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for time-series queries
CREATE INDEX idx_daily_entries_item_id ON daily_entries(item_id);
CREATE INDEX idx_daily_entries_scraped_at ON daily_entries(scraped_at);
CREATE INDEX idx_daily_entries_item_scraped ON daily_entries(item_id, scraped_at);

-- =====================
-- SCRAPE LOGS TABLE
-- =====================
-- Logs scraping runs and errors
CREATE TABLE scrape_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_id UUID REFERENCES sources(id) ON DELETE SET NULL,
    item_id UUID REFERENCES items(id) ON DELETE SET NULL,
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

-- View to get items with all related data
CREATE OR REPLACE VIEW items_full AS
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

-- View to get latest prices for each item
CREATE OR REPLACE VIEW latest_prices AS
SELECT DISTINCT ON (item_id)
    de.id,
    de.item_id,
    de.raw_price,
    de.volume,
    de.normalized_price,
    de.unit,
    de.in_stock,
    de.stock_status,
    de.scraped_at
FROM daily_entries de
ORDER BY item_id, scraped_at DESC;

-- =====================
-- SAMPLE DATA (Optional - for testing)
-- =====================
-- Uncomment and run to insert sample data

-- Insert Chaldal as a source
-- INSERT INTO sources (name, base_url, spider_name) VALUES 
--     ('Chaldal', 'https://chaldal.com', 'chaldal');

-- Insert sample categories
-- INSERT INTO categories (name) VALUES 
--     ('Staples'),
--     ('Cooking Essentials'),
--     ('Vegetables'),
--     ('Protein');

-- Insert sample subcategories (you'll need to get the category IDs first)
-- INSERT INTO subcategories (name, category_id) VALUES 
--     ('Rice', (SELECT id FROM categories WHERE name = 'Staples')),
--     ('Oil', (SELECT id FROM categories WHERE name = 'Cooking Essentials')),
--     ('Onion', (SELECT id FROM categories WHERE name = 'Vegetables')),
--     ('Eggs', (SELECT id FROM categories WHERE name = 'Protein'));

-- Insert sample brands
-- INSERT INTO brands (name) VALUES 
--     ('Rupchanda'),
--     ('Tatka');
