# Copilot Instructions for Market Monitor

## Project Overview

Market Monitor is a full-stack price tracking system for analyzing inflation in Bangladesh. It consists of:
1. **Scrapy scraper** (Python) - Automated data collection from e-commerce sites
2. **Supabase database** (PostgreSQL) - Centralized data store
3. **Next.js dashboard** (TypeScript) - CRUD UI and analytics visualization

The system runs daily GitHub Actions scrapes and stores time-series pricing data for inflation analysis.

## Architecture

### Database (Supabase)
PostgreSQL schema managed via [schema.sql](schema.sql). Key tables:

- **sources**: E-commerce platforms (Chaldal, Shwapno, etc.)
  - `spider_name` must match Scrapy spider `name` attribute
- **brands**: Product brands (use "Unbranded" for generic items, never NULL)
- **categories**: Top-level product categories
- **subcategories**: Linked to parent categories via `category_id` FK
- **items**: Products to scrape, linked to source, brand, and subcategory
  - `variety`: Product variant (e.g., "Hilsa", "Rohu" for fish, "Miniket" for rice)
  - `processing`: Processing state that affects price (e.g., "Cut", "Whole", "Filleted")
  - `origin`: Product origin - "local" for locally produced/grown goods, "foreign" for imported items
  - `is_active`: Soft delete flag (FALSE = don't scrape)
- **daily_entries**: Scraped price data with timestamps
  - `normalized_price` and `unit` enable cross-product price comparison
  - `scraped_at` tracks actual scrape time (may differ from insert time)
  - `is_on_sale`: Boolean flag indicating if product has a discount (default: FALSE)
  - `original_price`: MRP/original price before discount (nullable, only set when is_on_sale=TRUE)
- **scrape_logs**: Error and success logging with stack traces

Migrations live in [migrations/](migrations/) directory. Run manually in Supabase SQL editor.

### Scraper (Python + Scrapy)

**Data Flow:**
1. [run_scraper.py](run_scraper.py) → `SupabaseClient.get_items_by_source()` → active items
2. `BaseMarketSpider.start_requests()` → yield Scrapy requests for each item
3. Site-specific spider → `parse_product()` → extract price/availability
4. `BaseMarketSpider.parse()` → `SupabaseClient.insert_daily_entry()` → write to DB
5. Errors logged via `SupabaseClient.log_error()` → never crash entire scrape

**Key Files:**
- [run_scraper.py](run_scraper.py) - Main entry point, loads spiders from `SPIDER_REGISTRY`
- [market_monitor/spiders/base_spider.py](market_monitor/spiders/base_spider.py) - Base class with Supabase integration
- [market_monitor/spiders/chaldal_spider.py](market_monitor/spiders/chaldal_spider.py) - Example spider implementation
- [market_monitor/db/client.py](market_monitor/db/client.py) - Supabase client wrapper
- [seed_data.py](seed_data.py) - Database seeding script for initial data

**Spider Behavior:**
- All spiders inherit from `BaseMarketSpider`
- Implement `parse_product(response, item_data)` returning dict with keys:
  - `raw_price`, `volume`, `normalized_price`, `unit`, `in_stock`, `stock_status`
- Spider `name` must match `sources.spider_name` in database
- Items pulled from Supabase, not hardcoded
- Use `dont_filter=True` in requests to allow re-scraping same URLs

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

Both Chaldal and Shwapno spiders track product discounts using a 2-field system:

### Database Schema
- `is_on_sale` (BOOLEAN, default FALSE): Flag indicating product has a discount
- `original_price` (DECIMAL(10,2), nullable): MRP/original price before discount

### Implementation Patterns

**Chaldal Spider:**
```python
# Extract MRP from HTML structure
# <div class="fullPrice"><span>MRP ৳ </span><span>20</span></div>
original_price = None
mrp_text = response.css('div.fullPrice span::text').getall()
if mrp_text and len(mrp_text) >= 2:
    full_text = ''.join(mrp_text)
    if 'MRP' in full_text:
        mrp_match = re.search(r'MRP.*?(\d+(?:\.\d+)?)', full_text)
        if mrp_match:
            original_price = float(mrp_match.group(1))

return {
    # ...other fields...
    'is_on_sale': original_price is not None
}
if original_price is not None:
    result['original_price'] = original_price
```

**Shwapno Spider:**
```python
# Extract from JSON embedded in HTML
# Pattern: "oldPriceValue":"65.00","priceValue":"61.00"
original_price_match = re.search(r'"oldPriceValue"\s*:\s*"([\d.]+)"', html)
current_price_match = re.search(r'"priceValue"\s*:\s*"([\d.]+)"', html)

if original_price_match and current_price_match:
    original_price = float(original_price_match.group(1))
    current_price = float(current_price_match.group(1))
    
    if original_price > current_price:
        return {
            # ...other fields...
            'is_on_sale': True,
            'original_price': original_price
        }
```

### Key Rules
- **Only include `original_price` when `is_on_sale=True`**: Don't send `original_price` field at all for regular products
- **Validate discount exists**: Ensure `original_price > raw_price` before marking as sale
- **Handle missing data gracefully**: If MRP/original price not found, treat as regular product (is_on_sale=False)
- **Never fail on missing sale data**: Sale fields are optional; scrape continues even if not found

### Testing Sale Detection

**Test products with discounts:**
- Chaldal: Green Chilli (৳16 sale, ৳20 MRP)
- Shwapno: Vaseline (৳61 sale, ৳65 original)

**Test products without discounts:**
- Should return `is_on_sale: False`
- Should NOT include `original_price` field in return dict

**Test script pattern:**
```python
result = spider.parse_product(response, item_data)
if result.get('is_on_sale'):
    assert result.get('original_price') is not None
    assert result['original_price'] > result['raw_price']
    print(f"🔥 Sale: ৳{result['raw_price']} (was ৳{result['original_price']})")
else:
    assert 'original_price' not in result or result.get('original_price') is None
```

### Migration
Migration file: [migrations/004_add_sale_price_fields.sql](migrations/004_add_sale_price_fields.sql)

```sql
ALTER TABLE daily_entries 
ADD COLUMN is_on_sale BOOLEAN DEFAULT FALSE,
ADD COLUMN original_price DECIMAL(10, 2);
```

Execute in Supabase SQL Editor before running updated spiders.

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
