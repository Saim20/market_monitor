"""
Base spider class for all market monitor spiders.
Handles Supabase integration for pulling items and pushing results.
"""

import scrapy
import logging
from datetime import datetime
from typing import Optional
from ..db import SupabaseClient
from ..utils.normalization import generate_content_hash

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
        # NEW SCHEMA: Use get_scraped_items_by_source instead of get_items_by_source
        self.items_to_scrape = self.db.get_scraped_items_by_source(self.source['id'])
        
        if not self.items_to_scrape:
            logger.warning(f"No active scraped items found for source: {self.source['name']}")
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
        
        Data Quality Policy:
        - Rejects incomplete parse_product() returns (None values)
        - No data is better than corrupt data
        - All required fields must be present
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
            
            if not product_data:
                raise Exception("No product data extracted from parse_product()")
            
            # DATA QUALITY VALIDATION: Check required fields
            # Schema optimized: volume/unit removed from price_history (static on scraped_item)
            required_fields = ['raw_price', 'normalized_price', 'in_stock']
            missing_fields = [field for field in required_fields if product_data.get(field) is None]
            
            if missing_fields:
                raise Exception(f"Incomplete product data - missing required fields: {', '.join(missing_fields)}")
            
            # Validate price values are positive
            raw_price = product_data.get('raw_price')
            if raw_price <= 0:
                raise Exception(f"Invalid raw_price: {raw_price}")
            
            normalized_price = product_data.get('normalized_price')
            if normalized_price <= 0:
                raise Exception(f"Invalid normalized_price: {normalized_price}")
            
            # Calculate MRP (always filled per schema)
            # If on sale, original_price > raw_price. Otherwise, mrp = price.
            original_price = product_data.get('original_price')
            if original_price and original_price > raw_price:
                mrp = original_price
            else:
                mrp = raw_price
            
            # Convert in_stock boolean to stock_status ENUM
            # Valid values: 'in_stock', 'out_of_stock', 'limited', 'unknown'
            in_stock = product_data.get('in_stock')
            if in_stock is True:
                stock_status = 'in_stock'
            elif in_stock is False:
                stock_status = 'out_of_stock'
            else:
                stock_status = 'unknown'
            
            # Check for limited availability indicator
            stock_text = product_data.get('stock_status', '').lower()
            if 'limited' in stock_text:
                stock_status = 'limited'
            
            # Calculate content hash for shrinkflation detection
            # Uses utility function: MD5 hash of (raw_name + quantity_amount + quantity_unit)
            raw_name = item_data.get('raw_name', '')
            quantity_amount = item_data.get('quantity_amount')
            quantity_unit = item_data.get('quantity_unit')
            content_hash = generate_content_hash(raw_name, quantity_amount, quantity_unit)
            
            # Check for shrinkflation (content hash mismatch)
            stored_hash = item_data.get('content_hash')
            if stored_hash and stored_hash != content_hash:
                logger.warning(f"Shrinkflation alert! Content hash changed for {response.url}")
                logger.warning(f"  Old hash: {stored_hash}, New hash: {content_hash}")
                # Update the content hash in scraped_items
                self.db.update_scraped_item_content_hash(item_data['id'], content_hash)
            elif not stored_hash:
                # First time scraping - set initial content hash
                self.db.update_scraped_item_content_hash(item_data['id'], content_hash)
            
            # Prepare price history entry for database
            # NEW SCHEMA: Optimized - no volume/unit columns (static on scraped_item)
            price_entry = {
                'scraped_item_id': item_data['id'],
                'price': raw_price,
                'mrp': mrp,  # Always filled per schema
                'normalized_price': normalized_price,
                'stock_status': stock_status,  # ENUM type
                'scraped_at': scraped_at,
            }
            
            # Insert into database (NEW SCHEMA: insert_price_history)
            result = self.db.insert_price_history(price_entry)
            
            if result:
                self.db.log_success(
                    source_id=self.source['id'],
                    item_id=item_data['id'],
                    url=response.url
                )
                self.results.append(result)
                is_on_sale = mrp > raw_price
                sale_info = f" (MRP: ৳{mrp})" if is_on_sale else ""
                logger.info(f"Successfully scraped: {response.url} - Price: ৳{raw_price}{sale_info} (৳{normalized_price}/unit)")
                
                # Also yield the data for Scrapy's output
                yield self._build_output(item_data, product_data, scraped_at)
            else:
                raise Exception("Failed to insert price history entry")
                
        except Exception as e:
            self._log_error(str(e), item_data, response.url)
    
    def parse_product(self, response, item_data: dict) -> Optional[dict]:
        """
        Extract product data from response.
        
        Subclasses MUST implement this method.
        
        IMPORTANT: Return None or incomplete data only when extraction truly fails.
        Site-specific parsing is ALWAYS preferred over regex fallback.
        
        Args:
            response: Scrapy response object
            item_data: Scraped item metadata from database (includes master_product if linked)
            
        Returns:
            Dictionary containing:
                REQUIRED:
                - raw_price: float (shelf price in BDT)
                - normalized_price: float (price per base unit)
                - in_stock: bool
                
                OPTIONAL:
                - original_price: float (MRP if on sale, omit if not on sale)
                - stock_status: str (e.g., "Limited") - for detecting limited availability
                - barcode: str (EAN/GTIN from page for auto-matching)
                
            Return None if extraction fails completely (better than corrupt data)
            
        Note: volume/unit are static properties of scraped_item, not returned here.
              MRP calculation and stock_status ENUM conversion handled by base spider.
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
        # Extract nested data safely (NEW SCHEMA: master_product instead of item fields)
        master_product = item_data.get('master_product', {}) or {}
        brand = master_product.get('brand', {}) if master_product else {}
        subcategory = master_product.get('subcategory', {}) if master_product else {}
        category = subcategory.get('category', {}) if subcategory else {}
        
        # Calculate MRP for output
        raw_price = product_data.get('raw_price')
        original_price = product_data.get('original_price')
        mrp = original_price if original_price and original_price > raw_price else raw_price
        
        return {
            # Scraped item metadata
            'scraped_item_id': item_data['id'],
            'url': item_data['url'],
            'raw_name': item_data.get('raw_name'),
            
            # Master product metadata (if linked)
            'master_product_id': master_product.get('id') if master_product else None,
            'master_product_name': master_product.get('name') if master_product else None,
            'brand': brand.get('name') if brand else 'Unbranded',
            'category': category.get('name') if category else None,
            'subcategory': subcategory.get('name') if subcategory else None,
            'variety': master_product.get('variety') if master_product else None,
            'processing': master_product.get('processing') if master_product else None,
            'origin': master_product.get('origin') if master_product else None,
            
            # Scraped pricing data
            'price': raw_price,
            'mrp': mrp,
            'normalized_price': product_data.get('normalized_price'),
            'is_on_sale': mrp > raw_price,
            
            # Scraped availability data
            'in_stock': product_data.get('in_stock'),
            
            # Metadata
            'source': self.source_name,
            'timestamp': scraped_at
        }
    
    def closed(self, reason):
        """Called when spider closes. Log summary."""
        logger.info(f"Spider {self.name} closed: {reason}")
        logger.info(f"Successfully scraped: {len(self.results)} items")
        logger.info(f"Errors: {len(self.errors)} items")
