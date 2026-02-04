#!/usr/bin/env python3
"""
Main runner script for Market Monitor.

This script orchestrates the scraping process:
1. Connects to Supabase
2. Fetches items to scrape for specified sources
3. Runs the appropriate spiders
4. Stores results in Supabase

Usage:
    # Run all spiders
    python run_scraper.py
    
    # Run specific spider
    python run_scraper.py --spider chaldal
    
    # Dry run (don't write to database)
    python run_scraper.py --dry-run
"""

import argparse
import logging
import os
import sys
from datetime import datetime

from scrapy.crawler import CrawlerProcess
from scrapy.utils.project import get_project_settings

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from market_monitor.db import SupabaseClient
from market_monitor.spiders.chaldal_spider import ChaldalSpider
from market_monitor.spiders.shwapno_spider import ShwapnoSpider

# Configure logging
logging.basicConfig(
    level=logging.WARNING,  # Only show warnings and errors
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Suppress verbose Scrapy internal logs
logging.getLogger('scrapy').setLevel(logging.ERROR)
logging.getLogger('protego').setLevel(logging.ERROR)
logging.getLogger('filelock').setLevel(logging.ERROR)

# Registry of available spiders
SPIDER_REGISTRY = {
    'chaldal': ChaldalSpider,
    'shwapno': ShwapnoSpider,
}


def validate_environment():
    """Check that required environment variables are set."""
    required_vars = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY']
    missing = [var for var in required_vars if not os.environ.get(var)]
    
    if missing:
        logger.error(f"Missing required environment variables: {', '.join(missing)}")
        logger.error("Set these variables or create a .env file")
        return False
    return True


def load_env_file():
    """Load environment variables from .env file if it exists."""
    env_file = os.path.join(os.path.dirname(__file__), '.env')
    if os.path.exists(env_file):
        with open(env_file) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, value = line.split('=', 1)
                    os.environ.setdefault(key.strip(), value.strip())


def run_spiders(spider_names: list = None, dry_run: bool = False, test_mode: bool = False):
    """
    Run specified spiders or all spiders if none specified.
    
    Args:
        spider_names: List of spider names to run. If None, runs all.
        dry_run: DEPRECATED - use test_mode instead.
        test_mode: If True, don't write to database and show detailed logs (for testing).
    """
    # dry_run is legacy, map to test_mode
    if dry_run:
        logger.warning("--dry-run is deprecated, use --test-mode instead")
        test_mode = True
    # Determine which spiders to run
    if spider_names:
        spiders_to_run = {
            name: SPIDER_REGISTRY[name] 
            for name in spider_names 
            if name in SPIDER_REGISTRY
        }
        invalid = [name for name in spider_names if name not in SPIDER_REGISTRY]
        if invalid:
            logger.warning(f"Unknown spiders (skipping): {', '.join(invalid)}")
    else:
        spiders_to_run = SPIDER_REGISTRY
    
    if not spiders_to_run:
        logger.error("No valid spiders to run")
        return False
    
    print(f"Running spiders: {', '.join(spiders_to_run.keys())}")
    
    # Get Scrapy settings
    settings = get_project_settings()
    
    # Minimize log noise - only show errors
    settings.set('LOG_LEVEL', 'ERROR')
    settings.set('ROBOTSTXT_OBEY', True)
    
    # Ensure sequential processing (prevent dropped requests in GitHub Actions)
    settings.set('CONCURRENT_REQUESTS', 1)  # Process one at a time
    settings.set('CONCURRENT_REQUESTS_PER_DOMAIN', 1)
    settings.set('DOWNLOAD_DELAY', 2)  # 2 seconds between requests (conservative for CI)
    
    # Timeouts and retries for GitHub Actions reliability
    settings.set('DOWNLOAD_TIMEOUT', 30)  # 30 seconds per request
    settings.set('RETRY_TIMES', 3)  # Retry failed requests 3 times
    settings.set('RETRY_HTTP_CODES', [500, 502, 503, 504, 408, 429])  # Retry on server errors
    
    # Create crawler process
    process = CrawlerProcess(settings)
    
    # Add all spiders to the process
    for spider_name, spider_class in spiders_to_run.items():
        # Pass test_mode as spider argument
        process.crawl(spider_class, test_mode=test_mode)
    
    # Run all spiders
    start_time = datetime.now()
    print(f"Starting scrape at {start_time.strftime('%H:%M:%S')}")
    
    process.start()  # Blocks until all spiders complete
    
    end_time = datetime.now()
    duration = (end_time - start_time).total_seconds()
    print(f"Scrape completed in {duration:.1f} seconds")
    
    return True


def main():
    """Main entry point."""
    parser = argparse.ArgumentParser(
        description='Run Market Monitor web scrapers'
    )
    parser.add_argument(
        '--spider', '-s',
        action='append',
        dest='spiders',
        help='Spider to run (can be specified multiple times). '
             f'Available: {", ".join(SPIDER_REGISTRY.keys())}'
    )
    parser.add_argument(
        '--dry-run',
        action='store_true',
        help='DEPRECATED: Use --test-mode instead. Run without writing to database'
    )
    parser.add_argument(
        '--test-mode', '-t',
        action='store_true',
        help='Test mode: Fetch items and show detailed logs without writing to database'
    )
    parser.add_argument(
        '--list',
        action='store_true',
        help='List available spiders and exit'
    )
    
    args = parser.parse_args()
    
    # List spiders if requested
    if args.list:
        print("Available spiders:")
        for name in SPIDER_REGISTRY:
            print(f"  - {name}")
        return 0
    
    # Load .env file if present
    load_env_file()
    
    # Validate environment
    if not validate_environment():
        return 1
    
    # Verify database connection
    try:
        db = SupabaseClient()
        sources = db.get_all_sources()
        print(f"Connected to Supabase. Found {len(sources)} sources.")
    except Exception as e:
        logger.error(f"Failed to connect to Supabase: {e}")
        return 1
    
    # Run spiders
    test_mode = args.test_mode or args.dry_run
    if test_mode:
        print("🧪 Running in TEST MODE - no database writes will be performed")
    
    success = run_spiders(args.spiders, args.dry_run, test_mode)
    
    return 0 if success else 1


if __name__ == '__main__':
    sys.exit(main())
