# Market Monitor - Price Scraping System

A Scrapy-based web scraping system for tracking product prices across multiple e-commerce sources in Bangladesh. Data is stored in Supabase for analysis and inflation tracking.

## Features

- **Multi-source scraping**: Extensible architecture supports multiple e-commerce sites
- **Database-driven**: Items to scrape are managed in Supabase, not hardcoded
- **Price normalization**: Converts all prices to standard units (per kg, per L, per piece)
- **Automated scheduling**: Designed for GitHub Actions daily runs
- **Error logging**: All scraping errors are logged for debugging

## Setup

### 1. Install Dependencies

```bash
pip install -r requirements.txt
```

### 2. Set Up Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Go to SQL Editor and run the contents of `schema.sql` to create tables
3. Copy your project URL and API key from Settings > API

### 3. Configure Environment

```bash
# Copy example env file
cp .env.example .env

# Edit .env with your Supabase credentials
# Get these from Supabase Dashboard > Settings > Data API
nano .env
```

Required environment variables:
- `SUPABASE_URL` - Your project URL
- `SUPABASE_PUBLISHABLE_KEY` - Public key for client-side (optional)
- `SUPABASE_SECRET_KEY` - Secret key for server-side operations (required for scraping)

### 4. Seed Initial Data

Before running the scraper, you need to add sources and items to the database:

```sql
-- Add Chaldal as a source
INSERT INTO sources (name, base_url, spider_name) VALUES 
    ('Chaldal', 'https://chaldal.com', 'chaldal');

-- Add categories
INSERT INTO categories (name) VALUES 
    ('Staples'),
    ('Cooking Essentials'),
    ('Vegetables'),
    ('Protein');

-- Add subcategories (get category IDs first)
INSERT INTO subcategories (name, category_id) 
SELECT 'Rice', id FROM categories WHERE name = 'Staples';

-- Add brands
INSERT INTO brands (name) VALUES ('Rupchanda'), ('Tatka');

-- Add items (get all foreign key IDs first)
INSERT INTO items (url, variety, source_id, brand_id, subcategory_id)
SELECT 
    'https://chaldal.com/miniket-rice-standard-boiled-50-gm-5-kg',
    'Miniket',
    (SELECT id FROM sources WHERE spider_name = 'chaldal'),
    (SELECT id FROM brands WHERE name = 'Unbranded'),
    (SELECT id FROM subcategories WHERE name = 'Rice');
```

## Usage

### Run All Spiders

```bash
python run_scraper.py
```

### Run Specific Spider

```bash
python run_scraper.py --spider chaldal
```

### Test Mode (No Database Writes)

Run spiders in test mode to fetch items and see detailed logs without writing to the database:

```bash
# Test all spiders
python run_scraper.py --test-mode

# Test specific spider
python run_scraper.py --spider chaldal --test-mode

# Short form
python run_scraper.py -s chaldal -t
```

**Test mode features:**
- 🧪 Fetches items from Supabase (read-only)
- 📊 Shows detailed console output for each scraped product
- 🚫 Skips all database writes (price_history, error logs, content_hash updates)
- ✅ Perfect for debugging scraper logic
- 🔍 See exactly what would be inserted without affecting production data

### List Available Spiders

```bash
python run_scraper.py --list
```

### Run with Scrapy Directly

```bash
scrapy crawl chaldal
```

## Project Structure

```
market_monitor/
├── run_scraper.py          # Main entry point
├── schema.sql              # Supabase database schema
├── requirements.txt        # Python dependencies
├── .env.example           # Environment template
├── scrapy.cfg             # Scrapy configuration
└── market_monitor/
    ├── db/
    │   ├── __init__.py
    │   └── client.py      # Supabase client
    ├── spiders/
    │   ├── base_spider.py # Base spider class
    │   └── chaldal_spider.py
    ├── items.py
    ├── middlewares.py
    ├── pipelines.py
    └── settings.py
```

## Adding New Sources

1. **Add source to database**:
   ```sql
   INSERT INTO sources (name, base_url, spider_name) 
   VALUES ('New Source', 'https://newsource.com', 'new_source');
   ```

2. **Create spider file** (`market_monitor/spiders/new_source_spider.py`):
   ```python
   from .base_spider import BaseMarketSpider
   
   class NewSourceSpider(BaseMarketSpider):
       name = "new_source"  # Must match spider_name in DB
       source_name = "New Source"
       
       def parse_product(self, response, item_data):
           # Implement site-specific parsing
           return {
               'raw_price': ...,
               'volume': ...,
               'normalized_price': ...,
               'unit': ...,
               'in_stock': ...,
               'stock_status': ...
           }
   ```

3. **Register spider** in `run_scraper.py`:
   ```python
   from market_monitor.spiders.new_source_spider import NewSourceSpider
   
   SPIDER_REGISTRY = {
       'chaldal': ChaldalSpider,
       'new_source': NewSourceSpider,
   }
   ```

## GitHub Actions

See `.github/workflows/scrape.yml` for automated daily scraping.

## Database Views

The schema includes helpful views:

- `items_full`: Items with all related data (brand, category, source)
- `latest_prices`: Most recent price for each item

## License

MIT
