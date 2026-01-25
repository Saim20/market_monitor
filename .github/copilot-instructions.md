# Copilot Instructions for Market Monitor

## Project Overview

Market Monitor is a Scrapy-based web scraping system for tracking product prices across multiple e-commerce sources in Bangladesh. The goal is to collect daily price data for inflation analysis.

## Architecture

### Database (Supabase)
- **sources**: E-commerce platforms (Chaldal, Shwapno, etc.)
- **brands**: Product brands (use "Unbranded" for generic items, never NULL)
- **categories**: Top-level product categories
- **subcategories**: Linked to parent categories
- **items**: Products to scrape, linked to source, brand, and subcategory
- **daily_entries**: Scraped price data with timestamps
- **scrape_logs**: Error and success logging

### Spiders
- All spiders inherit from `BaseMarketSpider` in `market_monitor/spiders/base_spider.py`
- Each spider implements `parse_product(response, item_data)` method
- Spider `name` must match `sources.spider_name` in the database
- Items are pulled from Supabase, not hardcoded

### Key Files
- `run_scraper.py` - Main entry point
- `seed_data.py` - Database seeding script
- `schema.sql` - Supabase schema definition
- `market_monitor/db/client.py` - Supabase client wrapper

## Coding Conventions

### Python Style
- Use type hints for function parameters and return values
- Use docstrings for classes and public methods
- Prefer `Optional[type]` over `type | None` for compatibility
- Use logging instead of print statements in production code

### Database
- Always use foreign keys for relationships
- Brand is NOT nullable - use "Unbranded" for generic products
- Items have `is_active` flag for soft deletion
- All timestamps use ISO format with timezone (TIMESTAMPTZ)

### Environment Variables
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_PUBLISHABLE_KEY` - For client-side operations (read-only)
- `SUPABASE_SECRET_KEY` - For server-side operations (full access)
- Use `.env` file locally, GitHub Secrets for CI/CD

### Adding New Spiders

1. Create spider file: `market_monitor/spiders/{source}_spider.py`
2. Inherit from `BaseMarketSpider`
3. Set `name` (must match DB) and `source_name`
4. Implement `parse_product()` returning:
   ```python
   {
       'raw_price': float,
       'volume': str,  # e.g., "5 kg"
       'normalized_price': float,  # per standard unit
       'unit': str,  # 'kg', 'L', 'pcs', or 'unit'
       'in_stock': bool,
       'stock_status': str
   }
   ```
5. Register in `SPIDER_REGISTRY` in `run_scraper.py`
6. Add source entry to database

### Price Normalization
- Weights → per kg (grams converted)
- Volumes → per liter (ml converted)
- Piece items → per piece
- Unknown units → 'unit' (no conversion)

## Testing

Run scrapers locally:
```bash
python run_scraper.py --spider chaldal
```

Test with Scrapy directly:
```bash
scrapy crawl chaldal
```

## GitHub Actions

- Runs daily at 6:00 AM UTC (12:00 PM Bangladesh Time)
- Manual trigger available with optional spider selection
- Secrets required: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`

## Error Handling

- Log errors and continue scraping other items
- All errors stored in `scrape_logs` table
- Never crash the entire scrape for single item failures
