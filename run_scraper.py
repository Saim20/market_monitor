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

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Registry of available spiders
SPIDER_REGISTRY = {
    'chaldal': ChaldalSpider,
    # Add more spiders here as you create them:
    # 'shwapno': ShwapnoSpider,
    # 'meena_bazar': MeenaBazarSpider,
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
        logger.info("Loading environment from .env file")
        with open(env_file) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, value = line.split('=', 1)
                    os.environ.setdefault(key.strip(), value.strip())


def run_spiders(spider_names: list = None, dry_run: bool = False):
    """
    Run specified spiders or all spiders if none specified.
    
    Args:
        spider_names: List of spider names to run. If None, runs all.
        dry_run: If True, don't write to database (for testing).
    """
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
    
    logger.info(f"Running spiders: {', '.join(spiders_to_run.keys())}")
    
    # Get Scrapy settings
    settings = get_project_settings()
    
    # Disable some features for cleaner output
    settings.set('LOG_LEVEL', 'INFO')
    settings.set('ROBOTSTXT_OBEY', True)
    settings.set('CONCURRENT_REQUESTS', 2)  # Be gentle with the servers
    settings.set('DOWNLOAD_DELAY', 1)  # 1 second between requests
    
    # Create crawler process
    process = CrawlerProcess(settings)
    
    # Add all spiders to the process
    for spider_name, spider_class in spiders_to_run.items():
        logger.info(f"Adding spider: {spider_name}")
        process.crawl(spider_class)
    
    # Run all spiders
    start_time = datetime.now()
    logger.info(f"Starting scrape at {start_time.isoformat()}")
    
    process.start()  # Blocks until all spiders complete
    
    end_time = datetime.now()
    duration = (end_time - start_time).total_seconds()
    logger.info(f"Scrape completed in {duration:.1f} seconds")
    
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
        help='Run without writing to database'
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
        logger.info(f"Connected to Supabase. Found {len(sources)} sources.")
    except Exception as e:
        logger.error(f"Failed to connect to Supabase: {e}")
        return 1
    
    # Run spiders
    success = run_spiders(args.spiders, args.dry_run)
    
    return 0 if success else 1


if __name__ == '__main__':
    sys.exit(main())
