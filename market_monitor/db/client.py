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
        logger.error(f"Scrape error: {error} (url: {url})")
        return self.log_scrape(
            status='error',
            message=error,
            source_id=source_id,
            item_id=item_id,
            url=url
        )
    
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
