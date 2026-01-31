# Copilot Instructions for Market Monitor

## Project Overview

Market Monitor is a full-stack price tracking system for analyzing inflation in Bangladesh. It consists of:
1. **Scrapy scraper** (Python) - Automated data collection from e-commerce sites
2. **Supabase database** (PostgreSQL) - Centralized data store with master products architecture
3. **Next.js dashboard** (TypeScript) - CRUD UI, manual curation, and analytics visualization

The system runs daily GitHub Actions scrapes and stores time-series pricing data for inflation analysis.

## Architecture

### Database (Supabase) - Master Products Schema

PostgreSQL schema managed via [schema.sql](schema.sql) and [migrations/](migrations/) directory. Run migrations manually in Supabase SQL editor.

#### **Core Schema Tables:**

**Hierarchical Structure:**
```
master_products (canonical products)
    ↓ 1:N
scraped_items (source-specific URLs)
    ↓ 1:N
price_history (time-series pricing data)
```

**master_products** - Canonical product definitions for cross-source tracking
- `id` (UUID, PK)
- `name` (TEXT) - Human-readable name (e.g., "ACI Pure Miniket Rice 5kg")
- `brand_id` (UUID, FK → brands, RESTRICT) - Product brand (never NULL)
- `subcategory_id` (UUID, FK → subcategories, RESTRICT) - Product category
- `variety` (TEXT, nullable) - Product variant (e.g., "Miniket", "Basmati", "Hilsa")
- `processing` (TEXT, nullable) - Processing state (e.g., "Cut", "Whole", "Filleted")
- `origin` (TEXT, CHECK) - 'local' or 'foreign' (default: 'local')
- `base_unit` (ENUM: base_unit_type) - Standard unit: 'kg', 'L', 'pcs', 'dozen', 'unit'
- `base_quantity` (DECIMAL) - Standard package size (e.g., 5.0 for 5kg bags)
- `variant_label` (TEXT, nullable) - Escape hatch for edge cases (e.g., "Premium Pack", "Economy")
- `barcode` (TEXT, UNIQUE, nullable) - EAN/GTIN/UPC for automatic cross-source matching
- `created_at`, `updated_at` (TIMESTAMPTZ)
- **UNIQUE constraint:** (brand_id, subcategory_id, variety, processing, origin, base_quantity, base_unit, variant_label)
- **Philosophy:** Each variant (Miniket vs Basmati, 1kg vs 5kg) is a separate master product
- **Barcode:** The "golden key" - if available, enables 100% accurate cross-source product matching

**scraped_items** - Source-specific product URLs with metadata
- `id` (UUID, PK)
- `url` (TEXT, UNIQUE) - Product page URL on e-commerce site
- `master_product_id` (UUID, FK → master_products, SET NULL) - **Nullable for manual curation**
- `source_id` (UUID, FK → sources, CASCADE) - E-commerce platform
- `external_id` (TEXT, nullable) - Site-specific product ID
- `raw_name` (TEXT, nullable) - Product name as shown on site
- `barcode` (TEXT, nullable) - EAN/GTIN scraped from page metadata (for auto-matching)
- `quantity_amount` (DECIMAL) - Extracted quantity (e.g., 5.0, 0.5, 12.0)
- `quantity_unit` (TEXT) - Extracted unit (e.g., 'kg', 'gm', 'ml', 'pcs')
- `conversion_factor` (DECIMAL) - Multiplier to convert to master base_unit
- `content_hash` (TEXT) - MD5 hash of (raw_name + quantity) for shrinkflation detection
- `latest_price` (DECIMAL) - **Denormalized:** cached current price (updated by trigger)
- `latest_mrp` (DECIMAL) - **Denormalized:** cached MRP (updated by trigger)
- `latest_scraped_at` (TIMESTAMPTZ) - **Denormalized:** cached scrape time (updated by trigger)
- `is_active` (BOOLEAN, default TRUE) - Soft delete flag
- `created_at`, `updated_at` (TIMESTAMPTZ)
- **Key Design:** Nullable `master_product_id` allows gradual manual linking via dashboard
- **Performance:** Denormalized latest_* columns avoid slow DISTINCT ON queries for dashboard

**price_history** - Time-series scraped price data (OPTIMIZED FOR SCALE)
- `id` (UUID, PK)
- `scraped_item_id` (UUID, FK → scraped_items, CASCADE)
- `price` (DECIMAL, NOT NULL) - Current shelf price in BDT (may be discounted)
- `mrp` (DECIMAL, NOT NULL) - Maximum Retail Price (ALWAYS filled, use for inflation calc)
- `normalized_price` (DECIMAL) - Price per base unit (for comparison)
- `stock_status` (ENUM: stock_status_type, NOT NULL) - 'in_stock', 'out_of_stock', 'limited', 'unknown'
- `scraped_at` (TIMESTAMPTZ, NOT NULL) - Actual scrape time
- `created_at` (TIMESTAMPTZ)
- **Indexes:** scraped_item_id, scraped_at, composite (scraped_item_id, scraped_at)
- **Optimizations Applied:**
  - ❌ Removed `volume` and `unit` - static properties of scraped_item, not per-scrape data
  - ✅ `stock_status` is ENUM - saves space vs TEXT (table grows infinitely)
  - ✅ `mrp` always filled - no null checks: if on sale `price < mrp`, else `price = mrp`
  - ✅ Computed `is_on_sale` in views - no need to store: `(price < mrp)`
- **Constraint:** `mrp >= price` (sanity check)

**Supporting Tables** (unchanged):
- **sources**: E-commerce platforms (Chaldal, Shwapno, etc.)
  - `spider_name` must match Scrapy spider `name` attribute
- **brands**: Product brands (use "Unbranded" for generic items, never NULL)
- **categories**: Top-level product categories
- **subcategories**: Linked to parent categories via `category_id` FK
- **scrape_logs**: Error and success logging with stack traces

#### **Database Views:**

**scraped_items_full** - Denormalized view with all relationships
```sql
SELECT si.*, s.name AS source_name, mp.name AS master_product_name,
       si.barcode, si.content_hash, si.latest_price, si.latest_mrp,
       b.name AS brand_name, sc.name AS subcategory_name, c.name AS category_name
FROM scraped_items si
JOIN sources s ON si.source_id = s.id
LEFT JOIN master_products mp ON si.master_product_id = mp.id
...
```

**master_product_prices** - Cross-source price comparison view (FAST)
- Uses denormalized `latest_price`, `latest_mrp`, `latest_scraped_at` from scraped_items
- O(1) dashboard performance - no expensive DISTINCT ON queries
- Enables comparing same product across different sources
- Filters by is_active = TRUE
- Computed `is_on_sale` as `(si.latest_price < si.latest_mrp)`

**⚠️ latest_prices_new view REMOVED** - No longer needed with denormalized columns

#### **Automatic Maintenance (Database Trigger):**

**Trigger:** `trg_update_latest_price` on `price_history` table
- **Purpose:** Automatically updates denormalized columns in `scraped_items` for dashboard performance
- **When:** AFTER INSERT on price_history (fires on every scrape)
- **What it updates:**
  - `scraped_items.latest_price = NEW.price`
  - `scraped_items.latest_mrp = NEW.mrp`
  - `scraped_items.latest_scraped_at = NEW.scraped_at`
  - `scraped_items.updated_at = NOW()`
- **Benefit:** Dashboard queries read directly from scraped_items table (fast) instead of scanning millions of history rows
- **No scraper code needed:** Trigger handles synchronization automatically

#### **Manual Curation Workflow:**

1. **Initial State:** After migration, all scraped_items have `master_product_id = NULL`
2. **Dashboard Curation:** User manually links scraped_items to master_products
3. **Conversion Factor:** Calculated when linking (e.g., 500gm item → 0.5 for kg master)
4. **Scraping Continues:** Items with NULL master_product_id still get scraped (price_history collected)
5. **Analytics Benefit:** Once linked, cross-source price comparison becomes possible

#### **Shrinkflation Detection Workflow:**

**Problem:** Brands keep URL/price same but reduce quantity (e.g., 200g → 180g chips)
**Risk:** System reports "0% inflation" but user gets 10% less value

**Solution: Content Hash Monitoring**
1. **Scraper:** Calculate MD5 hash of `(raw_name + quantity_amount + quantity_unit)` on each scrape
2. **Compare:** Check if hash matches `scraped_items.content_hash`
3. **If mismatch:**
   - Log warning: "Quantity changed detected"
   - Update `scraped_items.content_hash` with new hash
   - Flag item in dashboard for manual review
   - Optionally: Update `quantity_amount`, `quantity_unit`, `conversion_factor`
4. **Dashboard:** Show "Content Changed" alert for items with recent hash updates
5. **User action:** Verify quantity change, update master_product link if needed

**Implementation Status:** Schema ready, scraper logic TODO

#### **Migration Path:**

**Recommended:** Run [schema.sql](schema.sql) directly in Supabase SQL Editor for fresh setup

**For existing databases:**
- [migrations/OPTIONAL_migrate_from_old_schema.sql](migrations/OPTIONAL_migrate_from_old_schema.sql) - Single migration to convert items/daily_entries to new schema
- Old migrations archived in [migrations/archive/](migrations/archive/) - kept for reference only

**Data Quality Policy:**
- **Acceptable data loss** for small existing datasets
- **No corrupt data** - validation rejects incomplete scrapes
- **Quality over quantity** - missing fields cause scrape rejection

### Scraper (Python + Scrapy)

**Data Flow (NEW SCHEMA):**
1. [run_scraper.py](run_scraper.py) → Spider initialization
2. `SupabaseClient.get_scraped_items_by_source()` → active scraped_items (replaces get_items_by_source)
3. `BaseMarketSpider.start_requests()` → yield Scrapy requests for each scraped_item
4. Site-specific spider → `parse_product()` → extract price/availability/barcode (site-specific logic)
5. `BaseMarketSpider.parse()` → validates required fields → calculates MRP → rejects incomplete data
6. Calculate content_hash: `MD5(raw_name + quantity_amount + quantity_unit)`
7. Compare hash with `scraped_items.content_hash` → log if changed (shrinkflation alert)
8. `SupabaseClient.insert_price_history()` → write to price_history table
9. **Trigger auto-fires:** updates `latest_price`, `latest_mrp`, `latest_scraped_at` in scraped_items
10. Errors logged via `SupabaseClient.log_error()` → never crash entire scrape

**Key Files:**
- [run_scraper.py](run_scraper.py) - Main entry point, loads spiders from `SPIDER_REGISTRY`
- [market_monitor/spiders/base_spider.py](market_monitor/spiders/base_spider.py) - Base class with Supabase integration and data validation
- [market_monitor/spiders/chaldal_spider.py](market_monitor/spiders/chaldal_spider.py) - Site-specific Chaldal parsing
- [market_monitor/spiders/shwapno_spider.py](market_monitor/spiders/shwapno_spider.py) - Site-specific Shwapno parsing
- [market_monitor/db/client.py](market_monitor/db/client.py) - Supabase client wrapper with master products methods
- [market_monitor/utils/normalization.py](market_monitor/utils/normalization.py) - **Regex fallback only** (use site-specific first)
- [seed_data.py](seed_data.py) - Database seeding script for initial data

**Data Quality Validation (UPDATED):**
```python
# In BaseMarketSpider.parse()
required_fields = ['raw_price', 'normalized_price', 'in_stock']
if missing_fields:
    raise Exception(f"Incomplete product data - missing: {missing_fields}")
if raw_price <= 0 or normalized_price <= 0:
    raise Exception("Invalid price values")

# Convert stock boolean to ENUM
stock_status = 'in_stock' if in_stock else 'out_of_stock'

# Calculate MRP (always filled)
original_price = product_data.get('original_price')
mrp = original_price if original_price and original_price > raw_price else raw_price

# No data is better than corrupt data
```

**Spider Behavior:**
- All spiders inherit from `BaseMarketSpider`
- Implement `parse_product(response, item_data)` returning dict with keys:
  - **Required:** `raw_price`, `normalized_price`, `in_stock`
  - **Optional:** `original_price` (MRP if on sale), `barcode` (EAN/GTIN from page)
  - **Removed:** `volume`, `unit`, `stock_status` (handled by base spider)
- Spider `name` must match `sources.spider_name` in database
- Scraped items pulled from Supabase via `get_scraped_items_by_source()`, not hardcoded
- Use `dont_filter=True` in requests to allow re-scraping same URLs
- **Data validation:** All required fields checked before DB insert - incomplete data rejected
- **Site-specific parsing first:** Use CSS selectors / JSON extraction, not regex
- **Regex fallback only:** Call `normalization.normalize_product_data()` when site parsing fails
- **Barcode extraction:** Check JSON-LD schema.org, meta tags, product API responses

### Dashboard (Next.js 15 + TypeScript)

Located in [dashboard/](dashboard/) directory. Uses App Router with Server Components.

**Key Patterns:**
- [dashboard/src/lib/supabase.ts](dashboard/src/lib/supabase.ts) - Dual clients:
  - `supabase` (client-side, RLS enforced)
  - `supabaseAdmin` (server-side, full access)
- Types auto-generated from Supabase: `bun run gen:types` → [database.types.ts](dashboard/src/lib/database.types.ts)
- [dashboard/src/components/ui/](dashboard/src/components/ui/) - Reusable component library
- [dashboard/src/app/](dashboard/src/app/) - Page routes (sources, brands, categories, items, analytics, logs)

## Developer Workflows

### Local Development

**Scraper:**
```bash
# Setup
python -m venv venv
source venv/bin/activate  # or `venv\Scripts\activate` on Windows
pip install -r requirements.txt
cp .env.example .env  # Edit with Supabase credentials

# Run specific spider
python run_scraper.py --spider chaldal

# Run all spiders
python run_scraper.py

# Test with Scrapy CLI (more verbose output)
scrapy crawl chaldal

# List available spiders
python run_scraper.py --list
```

**Dashboard:**
```bash
# Navigate to dashboard
cd dashboard

# Install dependencies (uses Bun)
bun install

# Generate TypeScript types from Supabase
bun run gen:types

# Start dev server (uses Turbopack)
bun run dev  # Runs on http://localhost:3000

# Build for production
bun run build
bun run start
```

### Environment Variables

**Scraper (.env in root):**
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_SECRET_KEY` - Server-side API key (full access)

**Dashboard (.env.local in dashboard/):**
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL (client-accessible)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Public API key (RLS enforced)
- `SUPABASE_SECRET_KEY` - Server-side API key (optional, for admin operations)

Get credentials from: Supabase Dashboard → Settings → API

### Database Operations

**Initial setup:**
1. Create Supabase project
2. Run [schema.sql](schema.sql) in SQL Editor
3. Run `python seed_data.py` to populate initial data

**Migrations:**
Apply manually via Supabase SQL Editor from [migrations/](migrations/) folder.

**Querying:**
- Python scraper: Use `SupabaseClient` class methods in [market_monitor/db/client.py](market_monitor/db/client.py)
- Dashboard: Import `supabase` or `supabaseAdmin` from [dashboard/src/lib/supabase.ts](dashboard/src/lib/supabase.ts)

## Coding Conventions

### Python (Scraper)
- **Type hints required** for function parameters and return values
- Use `Optional[type]` over `type | None` for Python 3.10 compatibility
- Docstrings for all classes and public methods (Google style)
- Logging over print statements: `logger.info()`, `logger.error()`, etc.
- Error handling: Log and continue, never crash entire scrape

**Example:**
```python
def get_items_by_source(self, source_id: str, active_only: bool = True) -> list:
    """Get all items for a specific source.
    
    Args:
        source_id: UUID of the source
        active_only: If True, only return items where is_active=True
        
    Returns:
        List of item dictionaries with nested brand/category data
    """
```

### TypeScript (Dashboard)
- Next.js 15 App Router patterns (Server Components by default)
- Use `"use client"` directive only when needed (forms, interactivity)
- Types imported from [database.types.ts](dashboard/src/lib/database.types.ts) (auto-generated)
- Tailwind CSS for styling (v4 syntax)
- Async Server Components fetch data directly (no API routes needed)

### Database Schema Rules
- **Foreign keys required** for all relationships (enforced at DB level)
- `brands.name` is NOT nullable - use "Unbranded" for generic products (default exists)
- `items.is_active` for soft deletion - set FALSE instead of deleting rows
- All timestamps are `TIMESTAMPTZ` (ISO format with timezone)
- Use `uuid_generate_v4()` for primary keys

### Scrapy Settings
- `CONCURRENT_REQUESTS_PER_DOMAIN = 1` - Polite scraping, one request at a time
- `DOWNLOAD_DELAY = 1` - 1 second between requests
- `ROBOTSTXT_OBEY = True` - Respect robots.txt
- Items not configured in Scrapy items.py - data structure defined in spider output

## Adding New Spiders

**Step-by-step:**

1. **Create spider file:** `market_monitor/spiders/{source}_spider.py`

2. **Inherit from BaseMarketSpider:**
```python
from .base_spider import BaseMarketSpider

class NewSourceSpider(BaseMarketSpider):
    name = "newsource"  # Must match DB spider_name
    source_name = "New Source"  # Human-readable name
```

3. **Implement `parse_product()` method:**
```python
def parse_product(self, response, item_data: dict) -> Optional[dict]:
    """Extract product data from page."""
    return {
        'raw_price': float,  # Original price from site
        'volume': str,  # e.g., "5 kg", "500 ml"
        'normalized_price': float,  # Price per standard unit
        'unit': str,  # 'kg', 'L', 'pcs', or 'unit'
        'in_stock': bool,
        'stock_status': str,  # e.g., "In Stock", "Limited"
        'is_on_sale': bool,  # Whether product has a discount
        'original_price': float  # Optional: MRP before discount (omit if not on sale)
    }
```

4. **Register in `SPIDER_REGISTRY`** in [run_scraper.py](run_scraper.py):
```python
SPIDER_REGISTRY = {
    'chaldal': ChaldalSpider,
    'newsource': NewSourceSpider,  # Add here
}
```

5. **Add source to database:**
```sql
INSERT INTO sources (name, base_url, spider_name) 
VALUES ('New Source', 'https://newsource.com', 'newsource');
```

6. **Add items** via dashboard UI or SQL, then run: `python run_scraper.py --spider newsource`

## Price Normalization Logic

All prices converted to standard units for cross-product comparison:

- **Weights** → per kg (grams converted: 500g → 0.5kg)
- **Volumes** → per liter (ml converted: 500ml → 0.5L)
- **Pieces** → per piece (`pcs` or `pc` in volume text)
- **Unknown** → `'unit'` (no conversion, raw price)

### Standard Units and Measurement Guidelines

**Weight Standards:**
- Base unit: **kilogram (kg)**
- Common conversions:
  - 1000 grams (g/gm) = 1 kg
  - 500g → 0.5 kg
  - 250g → 0.25 kg
- Always normalize to per-kg pricing for comparison
- Examples: Rice, flour, lentils, vegetables, meat, fish

**Volume Standards:**
- Base unit: **liter (L)**
- Common conversions:
  - 1000 milliliters (ml) = 1 L
  - 500ml → 0.5 L
  - 250ml → 0.25 L
- Always normalize to per-liter pricing for comparison
- Examples: Oil, milk, beverages, liquid soap

**Count Standards:**
- Base unit: **piece (pcs)**
- Individual items sold by count: eggs, fruits, packaged goods
- Extract count from text: "12 pcs", "6 eggs", "4 pack"
- Normalize to per-piece pricing when count is specified

**Bangladesh-Specific Considerations:**
- Metric system used (kg, L, not lb, oz, gallons)
- Common package sizes: 1kg, 2kg, 5kg bags for staples
- Loose items often sold in grams (vegetables, spices)
- Traditional units (seer, maund) should be converted to kg if encountered

**Origin Field Standards:**
- `local`: Domestically produced or grown in Bangladesh
  - Examples: Local rice (Miniket, Nazirshail), local vegetables, local fish
  - Benefits: No import duties, usually fresher, supports local economy
- `foreign`: Imported goods from other countries
  - Examples: Foreign apples, imported cooking oil, foreign cheese
  - Considerations: Import duties applied, may affect pricing
- Default to `local` when uncertain for Bangladesh-specific items
- Check product descriptions, brand origins, or packaging info for clues

**Implementation in spiders:**
```python
# Example from ChaldalSpider._extract_unit_price()
if unit in ['gm', 'g']:
    qty_kg = qty / 1000
    return {'price': round(price / qty_kg, 2), 'unit': 'kg'}
elif unit in ['ml']:
    qty_ltr = qty / 1000
    return {'price': round(price / qty_ltr, 2), 'unit': 'L'}
```

This allows comparing "500g @ ৳50" vs "1kg @ ৳90" → both become per-kg prices.

## Sale Price Tracking

Both Chaldal and Shwapno spiders track product discounts using MRP field:

### Database Schema (UPDATED)
- `price` (DECIMAL, NOT NULL): Current shelf price (may be discounted)
- `mrp` (DECIMAL, NOT NULL): Maximum Retail Price - **always filled**
- `is_on_sale` (computed in views): `(price < mrp)` - no storage needed
- **Old schema:** `is_on_sale` (BOOLEAN), `original_price` (nullable) - DEPRECATED

### Implementation Patterns

**Chaldal Spider (UPDATED):**
```python
# Extract current price and MRP from HTML structure
# <div class="fullPrice"><span>MRP ৳ </span><span>20</span></div>
current_price = float(response.css('.price::text').get())
mrp = current_price  # Default: not on sale

mrp_text = response.css('div.fullPrice span::text').getall()
if mrp_text and len(mrp_text) >= 2:
    full_text = ''.join(mrp_text)
    if 'MRP' in full_text:
        mrp_match = re.search(r'MRP.*?(\d+(?:\.\d+)?)', full_text)
        if mrp_match:
            mrp = float(mrp_match.group(1))

return {
    'raw_price': current_price,
    'original_price': mrp if mrp > current_price else None,  # Only if on sale
    # ...other fields...
}
# Base spider calculates: mrp = original_price or raw_price (always filled)
```

**Shwapno Spider (UPDATED):**
```python
# Extract from JSON embedded in HTML
# Pattern: "oldPriceValue":"65.00","priceValue":"61.00"
original_price_match = re.search(r'"oldPriceValue"\s*:\s*"([\d.]+)"', html)
current_price_match = re.search(r'"priceValue"\s*:\s*"([\d.]+)"', html)

if current_price_match:
    current_price = float(current_price_match.group(1))
    mrp = current_price  # Default: not on sale
    
    if original_price_match:
        mrp_candidate = float(original_price_match.group(1))
        if mrp_candidate > current_price:
            mrp = mrp_candidate
    
    return {
        'raw_price': current_price,
        'original_price': mrp if mrp > current_price else None,
        # ...other fields...
    }
# Base spider calculates: mrp = original_price or raw_price (always filled)
```

### Key Rules (UPDATED)
- **mrp is always filled**: Base spider sets `mrp = original_price if original_price else raw_price`
- **Only return `original_price` if on sale**: Don't send field for regular products
- **Validate discount exists**: Ensure `original_price > raw_price` before including
- **Handle missing data gracefully**: If MRP not found, `mrp = price` (no discount)
- **Never fail on missing sale data**: Sale fields are optional; scrape continues
- **Database trigger**: Automatically updates `scraped_items.latest_mrp` on insert
- **Dashboard queries**: Use `(price < mrp)` to compute `is_on_sale` - no stored field

### Testing Sale Detection

**Test products with discounts:**
- Chaldal: Green Chilli (৳16 sale, ৳20 MRP)
- Shwapno: Vaseline (৳61 sale, ৳65 original)

**Test products without discounts:**
- Should return `is_on_sale: False`
- Should NOT include `original_price` field in return dict

**Test script pattern (UPDATED):**
```python
result = spider.parse_product(response, item_data)

# Base spider will calculate mrp
raw_price = result['raw_price']
original_price = result.get('original_price')
mrp = original_price if original_price and original_price > raw_price else raw_price

if mrp > raw_price:
    print(f"🔥 Sale: ৳{raw_price} (MRP: ৳{mrp})")
    assert original_price is not None and original_price > raw_price
else:
    print(f"Regular: ৳{raw_price}")
    assert 'original_price' not in result or result.get('original_price') is None
```

### Migration
**Current Schema:** Run [schema.sql](schema.sql) in Supabase SQL Editor
- Creates `price_history` table with `price` and `mrp` columns (both NOT NULL)
- Creates `stock_status_type` ENUM
- Creates trigger `trg_update_latest_price` for denormalized columns
- No `is_on_sale` or `original_price` columns (deprecated)

**Old migrations (deprecated):** [migrations/004_add_sale_price_fields.sql](migrations/004_add_sale_price_fields.sql) - only for historical reference

## Testing & Debugging

### Scraper Testing
```bash
# Test single spider (verbose output)
scrapy crawl chaldal

# Test via run_scraper (with DB logging)
python run_scraper.py --spider chaldal

# Check scrape logs in database
# Query scrape_logs table for errors and timing
```

**Common Issues:**
- **No items scraped:** Check `items.is_active = true` for that source
- **Import errors:** Activate venv before running: `source venv/bin/activate`
- **Supabase errors:** Verify `.env` credentials match Supabase Dashboard → Settings → API

### Dashboard Testing
```bash
cd dashboard
bun run dev  # Hot reload enabled

# If types are stale after schema changes:
bun run gen:types
```

**Server Components Pattern:**
- Pages in `app/` are Server Components by default (can directly query DB)
- Add `"use client"` only for client interactivity (forms, onClick, etc.)
- Use `supabaseAdmin` in Server Components for full access (bypass RLS)

## GitHub Actions

**Workflow:** [.github/workflows/scrape.yml](.github/workflows/scrape.yml)

- **Scheduled:** Daily at 6:00 AM UTC (12:00 PM Bangladesh time)
- **Manual trigger:** Actions tab → "Daily Price Scrape" → Run workflow
  - Optionally specify spider name to run only one source
- **Secrets required:**
  - `SUPABASE_URL`
  - `SUPABASE_SECRET_KEY`

**Adding secrets:** Repository → Settings → Secrets and variables → Actions

## Error Handling Strategy

**Never crash the entire scrape:**
- `BaseMarketSpider.parse()` catches exceptions per item
- Errors logged to `scrape_logs` table with stack trace
- Other items continue scraping even if one fails
- Spider continues to next item via `_log_error()` method

**Error logging includes:**
- Full exception message
- Item ID and URL that failed
- Source ID
- Timestamp

**Monitoring:** Check [dashboard/src/app/logs/page.tsx](dashboard/src/app/logs/page.tsx) for recent errors
