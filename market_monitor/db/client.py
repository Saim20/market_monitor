"""
Supabase client for Market Monitor.
Handles all database operations for scraping items and storing prices.
"""

import os
import logging
from datetime import datetime
from typing import Optional
from supabase import create_client, Client

logger = logging.getLogger(__name__)


class SupabaseClient:
    """Client for interacting with Supabase database."""
    
    def __init__(self, use_secret_key: bool = True):
        """
        Initialize Supabase client using environment variables.
        
        Args:
            use_secret_key: If True, use SUPABASE_SECRET_KEY (for server-side operations).
                           If False, use SUPABASE_PUBLISHABLE_KEY (for client-side).
        """
        self.url = os.environ.get('SUPABASE_URL')
        
        if use_secret_key:
            self.key = os.environ.get('SUPABASE_SECRET_KEY')
            key_name = 'SUPABASE_SECRET_KEY'
        else:
            self.key = os.environ.get('SUPABASE_PUBLISHABLE_KEY')
            key_name = 'SUPABASE_PUBLISHABLE_KEY'
        
        if not self.url or not self.key:
            raise ValueError(
                f"Missing Supabase credentials. "
                f"Set SUPABASE_URL and {key_name} environment variables."
            )
        
        self.client: Client = create_client(self.url, self.key)
        logger.info("Supabase client initialized successfully")
    
    # =====================
    # SOURCE OPERATIONS
    # =====================
    
    def get_source_by_spider_name(self, spider_name: str) -> Optional[dict]:
        """Get source information by spider name."""
        response = self.client.table('sources').select('*').eq('spider_name', spider_name).execute()
        return response.data[0] if response.data else None
    
    def get_all_sources(self) -> list:
        """Get all registered sources."""
        response = self.client.table('sources').select('*').execute()
        return response.data
    
    # =====================
    # ITEM OPERATIONS
    # =====================
    
    def get_items_by_source(self, source_id: str, active_only: bool = True) -> list:
        """
        Get all items for a specific source.
        Returns items with full details (brand, category, subcategory).
        """
        query = self.client.table('items').select(
            '''
            id,
            url,
            variety,
            is_active,
            source_id,
            brand:brands(id, name),
            subcategory:subcategories(
                id,
                name,
                category:categories(id, name)
            )
            '''
        ).eq('source_id', source_id)
        
        if active_only:
            query = query.eq('is_active', True)
        
        response = query.execute()
        return response.data
    
    def get_items_by_spider_name(self, spider_name: str, active_only: bool = True) -> list:
        """
        Get all items for a specific spider.
        Convenience method that looks up source by spider name first.
        """
        source = self.get_source_by_spider_name(spider_name)
        if not source:
            logger.warning(f"No source found for spider: {spider_name}")
            return []
        
        return self.get_items_by_source(source['id'], active_only)
    
    def get_all_active_items(self) -> list:
        """Get all active items across all sources."""
        response = self.client.table('items').select(
            '''
            id,
            url,
            variety,
            source:sources(id, name, spider_name),
            brand:brands(id, name),
            subcategory:subcategories(
                id,
                name,
                category:categories(id, name)
            )
            '''
        ).eq('is_active', True).execute()
        return response.data
    
    # =====================
    # DAILY ENTRY OPERATIONS
    # =====================
    
    def insert_daily_entry(self, entry: dict) -> dict:
        """
        Insert a new daily price entry.
        
        Args:
            entry: Dictionary containing:
                - item_id: UUID of the item
                - raw_price: Original price
                - volume: Volume text (e.g., "5 kg")
                - normalized_price: Price per standard unit
                - unit: Normalized unit (kg, L, pcs)
                - in_stock: Boolean availability
                - stock_status: Status message
                - scraped_at: ISO timestamp of scrape
        """
        response = self.client.table('daily_entries').insert(entry).execute()
        return response.data[0] if response.data else None
    
    def insert_daily_entries_batch(self, entries: list) -> list:
        """Insert multiple daily entries in a single batch."""
        if not entries:
            return []
        response = self.client.table('daily_entries').insert(entries).execute()
        return response.data
    
    def get_latest_price(self, item_id: str) -> Optional[dict]:
        """Get the most recent price entry for an item."""
        response = self.client.table('daily_entries').select('*').eq(
            'item_id', item_id
        ).order('scraped_at', desc=True).limit(1).execute()
        return response.data[0] if response.data else None
    
    def get_price_history(self, item_id: str, days: int = 30) -> list:
        """Get price history for an item over the specified number of days."""
        from datetime import timedelta
        cutoff = (datetime.now() - timedelta(days=days)).isoformat()
        
        response = self.client.table('daily_entries').select('*').eq(
            'item_id', item_id
        ).gte('scraped_at', cutoff).order('scraped_at', desc=True).execute()
        return response.data
    
    # =====================
    # LOGGING OPERATIONS
    # =====================
    
    def log_scrape(
        self,
        status: str,
        message: str = None,
        source_id: str = None,
        item_id: str = None,
        url: str = None
    ) -> dict:
        """
        Log a scraping event.
        
        Args:
            status: 'success', 'error', or 'skipped'
            message: Optional message/error details
            source_id: UUID of the source
            item_id: UUID of the item (if applicable)
            url: URL that was scraped
        """
        log_entry = {
            'status': status,
            'message': message,
            'source_id': source_id,
            'item_id': item_id,
            'url': url
        }
        # Remove None values
        log_entry = {k: v for k, v in log_entry.items() if v is not None}
        
        response = self.client.table('scrape_logs').insert(log_entry).execute()
        return response.data[0] if response.data else None
    
    def log_error(self, error: str, source_id: str = None, item_id: str = None, url: str = None):
        """Convenience method to log an error."""
        # Always log to console first
        logger.error(f"Scrape error: {error} (url: {url})")
        
        # Try to log to database, but don't fail if it doesn't work
        try:
            return self.log_scrape(
                status='error',
                message=error,
                source_id=source_id,
                item_id=item_id,
                url=url
            )
        except Exception as db_error:
            logger.warning(f"Failed to write error log to database: {db_error}")
            # Return None to indicate DB write failed, but error was still logged to console
            return None
    
    def log_success(self, source_id: str = None, item_id: str = None, url: str = None):
        """Convenience method to log a successful scrape."""
        return self.log_scrape(
            status='success',
            source_id=source_id,
            item_id=item_id,
            url=url
        )
    
    # =====================
    # UTILITY METHODS
    # =====================
    
    def get_or_create_brand(self, brand_name: str) -> dict:
        """Get existing brand or create new one."""
        response = self.client.table('brands').select('*').eq('name', brand_name).execute()
        if response.data:
            return response.data[0]
        
        response = self.client.table('brands').insert({'name': brand_name}).execute()
        return response.data[0]
    
    def get_or_create_category(self, category_name: str) -> dict:
        """Get existing category or create new one."""
        response = self.client.table('categories').select('*').eq('name', category_name).execute()
        if response.data:
            return response.data[0]
        
        response = self.client.table('categories').insert({'name': category_name}).execute()
        return response.data[0]
    
    def get_or_create_subcategory(self, subcategory_name: str, category_id: str) -> dict:
        """Get existing subcategory or create new one."""
        response = self.client.table('subcategories').select('*').eq(
            'name', subcategory_name
        ).eq('category_id', category_id).execute()
        if response.data:
            return response.data[0]
        
        response = self.client.table('subcategories').insert({
            'name': subcategory_name,
            'category_id': category_id
        }).execute()
        return response.data[0]
    
    def create_item(
        self,
        url: str,
        source_id: str,
        brand_id: str,
        subcategory_id: str,
        variety: str = None
    ) -> dict:
        """Create a new item to be scraped."""
        item_data = {
            'url': url,
            'source_id': source_id,
            'brand_id': brand_id,
            'subcategory_id': subcategory_id,
            'variety': variety,
            'is_active': True
        }
        response = self.client.table('items').insert(item_data).execute()
        return response.data[0] if response.data else None
    
    # =====================
    # MASTER PRODUCTS OPERATIONS (New Schema)
    # =====================
    
    def get_or_create_master_product(
        self,
        name: str,
        brand_id: str,
        subcategory_id: str,
        base_unit: str,
        base_quantity: float,
        variety: str = None,
        processing: str = None,
        origin: str = 'local'
    ) -> dict:
        """
        Get existing master product or create new one.
        
        Master products are uniquely identified by:
        brand + subcategory + variety + processing + origin + base_quantity + base_unit
        
        Args:
            name: Human-readable product name
            brand_id: UUID of brand
            subcategory_id: UUID of subcategory
            base_unit: Standard unit ('kg', 'L', 'pcs', 'dozen', 'unit')
            base_quantity: Standard package size (e.g., 5.0 for 5kg bags)
            variety: Product variant (e.g., "Miniket", "Basmati")
            processing: Processing type (e.g., "Cut", "Whole")
            origin: 'local' or 'foreign'
            
        Returns:
            Master product dict with id
        """
        # Query for existing master product
        query = self.client.table('master_products').select('*').eq(
            'brand_id', brand_id
        ).eq('subcategory_id', subcategory_id).eq('origin', origin).eq(
            'base_unit', base_unit
        ).eq('base_quantity', base_quantity)
        
        # Handle nullable fields
        if variety is not None:
            query = query.eq('variety', variety)
        else:
            query = query.is_('variety', 'null')
        
        if processing is not None:
            query = query.eq('processing', processing)
        else:
            query = query.is_('processing', 'null')
        
        response = query.execute()
        
        if response.data:
            return response.data[0]
        
        # Create new master product
        master_product_data = {
            'name': name,
            'brand_id': brand_id,
            'subcategory_id': subcategory_id,
            'variety': variety,
            'processing': processing,
            'origin': origin,
            'base_unit': base_unit,
            'base_quantity': base_quantity
        }
        
        response = self.client.table('master_products').insert(master_product_data).execute()
        return response.data[0] if response.data else None
    
    def get_master_product_by_id(self, master_product_id: str) -> Optional[dict]:
        """Get master product by ID with full relationships."""
        response = self.client.table('master_products').select(
            '''
            id,
            name,
            variety,
            processing,
            origin,
            base_unit,
            base_quantity,
            brand:brands(id, name),
            subcategory:subcategories(
                id,
                name,
                category:categories(id, name)
            )
            '''
        ).eq('id', master_product_id).execute()
        return response.data[0] if response.data else None
    
    # =====================
    # SCRAPED ITEMS OPERATIONS (New Schema)
    # =====================
    
    def get_scraped_items_by_source(self, source_id: str, active_only: bool = True) -> list:
        """
        Get all scraped items for a specific source.
        Returns items with full details including linked master_product.
        
        This replaces get_items_by_source() in the new schema.
        """
        query = self.client.table('scraped_items').select(
            '''
            id,
            url,
            external_id,
            raw_name,
            barcode,
            quantity_amount,
            quantity_unit,
            conversion_factor,
            content_hash,
            is_active,
            source_id,
            master_product:master_products(
                id,
                name,
                variety,
                processing,
                origin,
                base_unit,
                base_quantity,
                brand:brands(id, name),
                subcategory:subcategories(
                    id,
                    name,
                    category:categories(id, name)
                )
            )
            '''
        ).eq('source_id', source_id)
        
        if active_only:
            query = query.eq('is_active', True)
        
        response = query.execute()
        return response.data
    
    def get_scraped_items_by_spider_name(self, spider_name: str, active_only: bool = True) -> list:
        """
        Get all scraped items for a specific spider.
        Convenience method that looks up source by spider name first.
        """
        source = self.get_source_by_spider_name(spider_name)
        if not source:
            logger.warning(f"No source found for spider: {spider_name}")
            return []
        
        return self.get_scraped_items_by_source(source['id'], active_only)
    
    def create_scraped_item(
        self,
        url: str,
        source_id: str,
        raw_name: str = None,
        master_product_id: str = None,
        external_id: str = None,
        quantity_amount: float = None,
        quantity_unit: str = None,
        conversion_factor: float = None
    ) -> dict:
        """
        Create a new scraped item.
        
        Args:
            url: Product page URL
            source_id: UUID of source
            raw_name: Product name from site
            master_product_id: UUID of linked master product (nullable)
            external_id: Site-specific product ID
            quantity_amount: Extracted quantity
            quantity_unit: Extracted unit
            conversion_factor: Multiplier to base unit
            
        Returns:
            Created scraped_item dict
        """
        item_data = {
            'url': url,
            'source_id': source_id,
            'raw_name': raw_name,
            'master_product_id': master_product_id,
            'external_id': external_id,
            'quantity_amount': quantity_amount,
            'quantity_unit': quantity_unit,
            'conversion_factor': conversion_factor,
            'is_active': True
        }
        
        # Remove None values
        item_data = {k: v for k, v in item_data.items() if v is not None}
        
        response = self.client.table('scraped_items').insert(item_data).execute()
        return response.data[0] if response.data else None
    
    def link_scraped_item_to_master(
        self,
        scraped_item_id: str,
        master_product_id: str,
        conversion_factor: float
    ) -> dict:
        """
        Link a scraped item to a master product (manual curation).
        
        Args:
            scraped_item_id: UUID of scraped item
            master_product_id: UUID of master product to link
            conversion_factor: Calculated conversion factor
            
        Returns:
            Updated scraped_item dict
        """
        update_data = {
            'master_product_id': master_product_id,
            'conversion_factor': conversion_factor,
            'updated_at': datetime.now().isoformat()
        }
        
        response = self.client.table('scraped_items').update(update_data).eq(
            'id', scraped_item_id
        ).execute()
        return response.data[0] if response.data else None
    
    def unlink_scraped_item(self, scraped_item_id: str) -> dict:
        """Remove master product link from scraped item."""
        update_data = {
            'master_product_id': None,
            'conversion_factor': None,
            'updated_at': datetime.now().isoformat()
        }
        
        response = self.client.table('scraped_items').update(update_data).eq(
            'id', scraped_item_id
        ).execute()
        return response.data[0] if response.data else None
    
    def update_scraped_item_content_hash(
        self,
        scraped_item_id: str,
        content_hash: str
    ) -> Optional[dict]:
        """
        Update the content hash for a scraped item (shrinkflation detection).
        
        The content hash is MD5(raw_name + quantity_amount + quantity_unit).
        When this changes between scrapes, it indicates the product quantity
        may have silently changed (shrinkflation).
        
        Args:
            scraped_item_id: UUID of scraped item
            content_hash: New MD5 hash of content
            
        Returns:
            Updated scraped_item dict
        """
        update_data = {
            'content_hash': content_hash,
            'updated_at': datetime.now().isoformat()
        }
        
        response = self.client.table('scraped_items').update(update_data).eq(
            'id', scraped_item_id
        ).execute()
        return response.data[0] if response.data else None
    
    # =====================
    # PRICE HISTORY OPERATIONS (New Schema)
    # =====================
    
    def insert_price_history(self, entry: dict) -> dict:
        """
        Insert a new price history entry.
        
        This replaces insert_daily_entry() in the new schema.
        
        Schema optimizations applied:
        - No volume/unit columns (static properties of scraped_item)
        - stock_status is ENUM: 'in_stock', 'out_of_stock', 'limited', 'unknown'
        - mrp always filled (if not on sale: mrp = price)
        
        Args:
            entry: Dictionary containing:
                - scraped_item_id: UUID of the scraped item
                - price: Current shelf price in BDT (may be discounted)
                - mrp: Maximum Retail Price (always filled, use for inflation calc)
                - normalized_price: Price per standard unit
                - stock_status: ENUM ('in_stock', 'out_of_stock', 'limited', 'unknown')
                - scraped_at: ISO timestamp of scrape
                
        Returns:
            Inserted price_history dict
        """
        response = self.client.table('price_history').insert(entry).execute()
        return response.data[0] if response.data else None
    
    def insert_price_history_batch(self, entries: list) -> list:
        """Insert multiple price history entries in a single batch."""
        if not entries:
            return []
        response = self.client.table('price_history').insert(entries).execute()
        return response.data
    
    def get_latest_price_for_scraped_item(self, scraped_item_id: str) -> Optional[dict]:
        """Get the most recent price entry for a scraped item."""
        response = self.client.table('price_history').select('*').eq(
            'scraped_item_id', scraped_item_id
        ).order('scraped_at', desc=True).limit(1).execute()
        return response.data[0] if response.data else None
    
    def get_price_history_for_scraped_item(self, scraped_item_id: str, days: int = 30) -> list:
        """Get price history for a scraped item over the specified number of days."""
        from datetime import timedelta
        cutoff = (datetime.now() - timedelta(days=days)).isoformat()
        
        response = self.client.table('price_history').select('*').eq(
            'scraped_item_id', scraped_item_id
        ).gte('scraped_at', cutoff).order('scraped_at', desc=True).execute()
        return response.data
    
    def get_price_history_for_master_product(self, master_product_id: str, days: int = 30) -> list:
        """
        Get price history for all scraped items linked to a master product.
        Enables cross-source price comparison.
        """
        from datetime import timedelta
        cutoff = (datetime.now() - timedelta(days=days)).isoformat()
        
        response = self.client.table('price_history').select(
            '''
            id,
            price,
            mrp,
            normalized_price,
            stock_status,
            scraped_at,
            scraped_item:scraped_items(
                id,
                url,
                quantity_amount,
                quantity_unit,
                source:sources(id, name, spider_name)
            )
            '''
        ).eq('scraped_items.master_product_id', master_product_id).gte(
            'scraped_at', cutoff
        ).order('scraped_at', desc=True).execute()
        return response.data
