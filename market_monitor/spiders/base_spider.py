"""
Base spider class for all market monitor spiders.
Handles Supabase integration for pulling items and pushing results.
"""

import scrapy
import logging
from datetime import datetime
from typing import Optional
from ..db import SupabaseClient

logger = logging.getLogger(__name__)


class BaseMarketSpider(scrapy.Spider):
    """
    Base spider that integrates with Supabase.
    
    All source-specific spiders should inherit from this class
    and implement the parse_product method.
    """
    
    # Subclasses must define these
    name = None  # Spider name (must match sources.spider_name in DB)
    source_name = None  # Human-readable source name
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.db: Optional[SupabaseClient] = None
        self.source: Optional[dict] = None
        self.items_to_scrape: list = []
        self.results: list = []
        self.errors: list = []
    
    def start_requests(self):
        """
        Initialize database connection and fetch items to scrape.
        Generates requests for each item with metadata attached.
        """
        # Initialize Supabase client
        try:
            self.db = SupabaseClient()
        except ValueError as e:
            logger.error(f"Failed to initialize Supabase client: {e}")
            return
        
        # Get source information
        self.source = self.db.get_source_by_spider_name(self.name)
        if not self.source:
            logger.error(f"No source found in database for spider: {self.name}")
            return
        
        logger.info(f"Starting scrape for source: {self.source['name']}")
        
        # Fetch items to scrape from database
        self.items_to_scrape = self.db.get_items_by_source(self.source['id'])
        
        if not self.items_to_scrape:
            logger.warning(f"No active items found for source: {self.source['name']}")
            return
        
        logger.info(f"Found {len(self.items_to_scrape)} items to scrape")
        
        # Generate requests for each item
        for item in self.items_to_scrape:
            yield scrapy.Request(
                url=item['url'],
                callback=self.parse,
                errback=self.handle_error,
                meta={'item_data': item},
                dont_filter=True  # Allow re-scraping same URLs
            )
    
    def parse(self, response):
        """
        Main parse method. Extracts product data and stores in database.
        Subclasses should override parse_product instead of this method.
        """
        item_data = response.meta['item_data']
        scraped_at = datetime.now().isoformat()
        
        # Check for HTTP errors (403, 404, etc.)
        if response.status != 200:
            error_msg = f"HTTP {response.status} error"
            logger.warning(f"{error_msg} for {response.url}")
            self._log_error(error_msg, item_data, response.url)
            return
        
        try:
            # Call subclass implementation to extract product data
            product_data = self.parse_product(response, item_data)
            
            if product_data:
                # Prepare daily entry for database
                daily_entry = {
                    'item_id': item_data['id'],
                    'raw_price': product_data.get('raw_price'),
                    'volume': product_data.get('volume'),
                    'normalized_price': product_data.get('normalized_price'),
                    'unit': product_data.get('unit'),
                    'in_stock': product_data.get('in_stock', True),
                    'stock_status': product_data.get('stock_status', 'Unknown'),
                    'scraped_at': scraped_at,
                    'is_on_sale': product_data.get('is_on_sale', False),
                }
                
                # Add original_price only if product is on sale
                if product_data.get('original_price') is not None:
                    daily_entry['original_price'] = product_data.get('original_price')
                
                # Insert into database
                result = self.db.insert_daily_entry(daily_entry)
                
                if result:
                    self.db.log_success(
                        source_id=self.source['id'],
                        item_id=item_data['id'],
                        url=response.url
                    )
                    self.results.append(result)
                    logger.info(f"Successfully scraped: {response.url}")
                    
                    # Also yield the data for Scrapy's output
                    yield self._build_output(item_data, product_data, scraped_at)
                else:
                    raise Exception("Failed to insert daily entry")
            else:
                raise Exception("No product data extracted")
                
        except Exception as e:
            self._log_error(str(e), item_data, response.url)
    
    def parse_product(self, response, item_data: dict) -> Optional[dict]:
        """
        Extract product data from response.
        
        Subclasses MUST implement this method.
        
        Args:
            response: Scrapy response object
            item_data: Item metadata from database
            
        Returns:
            Dictionary containing:
                - raw_price: float
                - volume: str (e.g., "5 kg")
                - normalized_price: float
                - unit: str (kg, L, pcs, unit)
                - in_stock: bool
                - stock_status: str
        """
        raise NotImplementedError("Subclasses must implement parse_product")
    
    def handle_error(self, failure):
        """Handle request failures."""
        request = failure.request
        item_data = request.meta.get('item_data', {})
        error_msg = str(failure.value)
        
        self._log_error(error_msg, item_data, request.url)
    
    def _log_error(self, error: str, item_data: dict, url: str):
        """Log an error to database and local logger."""
        logger.error(f"Error scraping {url}: {error}")
        self.errors.append({'url': url, 'error': error})
        
        if self.db and self.source:
            self.db.log_error(
                error=error,
                source_id=self.source['id'],
                item_id=item_data.get('id'),
                url=url
            )
    
    def _build_output(self, item_data: dict, product_data: dict, scraped_at: str) -> dict:
        """Build the output dictionary for Scrapy."""
        # Extract nested data safely
        brand = item_data.get('brand', {})
        subcategory = item_data.get('subcategory', {})
        category = subcategory.get('category', {}) if subcategory else {}
        
        return {
            # Item metadata from database
            'item_id': item_data['id'],
            'brand': brand.get('name') if brand else 'Unbranded',
            'category': category.get('name') if category else None,
            'subcategory': subcategory.get('name') if subcategory else None,
            'variety': item_data.get('variety'),
            
            # Scraped pricing data
            'raw_price': product_data.get('raw_price'),
            'volume': product_data.get('volume'),
            'normalized_price': product_data.get('normalized_price'),
            'unit': product_data.get('unit'),
            
            # Scraped availability data
            'in_stock': product_data.get('in_stock'),
            'stock_status': product_data.get('stock_status'),
            
            # Metadata
            'url': item_data['url'],
            'source': self.source_name,
            'timestamp': scraped_at
        }
    
    def closed(self, reason):
        """Called when spider closes. Log summary."""
        logger.info(f"Spider {self.name} closed: {reason}")
        logger.info(f"Successfully scraped: {len(self.results)} items")
        logger.info(f"Errors: {len(self.errors)} items")
