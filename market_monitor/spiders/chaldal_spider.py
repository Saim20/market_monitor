"""
Chaldal Spider - Scrapes product data from chaldal.com

This spider inherits from BaseMarketSpider and implements
the site-specific parsing logic for Chaldal.
"""

import re
import logging
from typing import Optional
from .base_spider import BaseMarketSpider

logger = logging.getLogger(__name__)


class ChaldalSpider(BaseMarketSpider):
    """Spider for scraping product data from Chaldal."""
    
    name = "chaldal"  # Must match sources.spider_name in database
    source_name = "Chaldal"
    
    def parse_product(self, response, item_data: dict) -> Optional[dict]:
        """
        Extract product data from Chaldal product page.
        
        Args:
            response: Scrapy response object
            item_data: Item metadata from database
            
        Returns:
            Dictionary with price and availability data
        """
        # Extract product name
        # Structure: <h1>Ahmed Chicken Masala</h1> or <meta itemprop="name" content="...">
        product_name = (
            response.css('[itemprop="name"]::text').get() or
            response.css('h1::text').get() or
            response.css('div.name h1::text').get()
        )
        if product_name:
            product_name = product_name.strip()
        
        # Extract volume from the span that follows the product name
        # Structure: <h1>Product Name</h1><span>12 pcs</span>
        volume_text = response.css('div.nameAndSubtext span::text').get()
        
        # Extract price from structured data (itemprop="price")
        price_value = response.css('span[itemprop="price"]::attr(content)').get()
        if not price_value:
            # Fallback to text content
            price_value = response.css('span[itemprop="price"] span::text').get()
        
        if not price_value:
            logger.warning(f"No price found for: {response.url}")
            return None
        
        # Check for MRP (original price) if product is on sale
        # MRP appears in <div class="fullPrice"><span>MRP ৳ </span><span>20</span></div>
        original_price = None
        mrp_text = response.css('div.fullPrice span::text').getall()
        if mrp_text and len(mrp_text) >= 2:
            # Join text nodes and extract number after "MRP"
            full_text = ''.join(mrp_text)
            if 'MRP' in full_text:
                mrp_match = re.search(r'MRP.*?(\d+(?:\.\d+)?)', full_text)
                if mrp_match:
                    original_price = float(mrp_match.group(1))
        
        # Extract stock status from schema.org markup
        availability = response.css('link[itemprop="availability"]::attr(href)').get()
        
        # Determine stock status
        in_stock = True
        stock_message = "Available"
        
        if availability:
            if "InStock" in availability:
                in_stock = True
                stock_message = "In Stock"
            elif "OutOfStock" in availability:
                in_stock = False
                stock_message = "Out of Stock"
            elif "LimitedAvailability" in availability:
                in_stock = True
                stock_message = "Limited Availability"
        
        # Check for limited quantity messages
        if response.css('::text').re(r'Sorry.*Limited quantity available'):
            stock_message = "Limited Quantity Available"
        
        # Parse and normalize price
        clean_price = float(price_value)
        clean_unit = self._extract_unit_price(clean_price, volume_text)
        
        # Build result dict with required fields
        # Note: volume/unit are static properties of scraped_item, not stored in price_history
        # MRP calculation and stock_status ENUM conversion handled by base spider
        result = {
            'product_name': product_name,
            'raw_price': clean_price,
            'volume': volume_text or '',
            'normalized_price': clean_unit['price'],
            'unit': clean_unit['unit'],
            'in_stock': in_stock,
        }
        
        # Add optional stock_status for limited availability detection
        if 'limited' in stock_message.lower():
            result['stock_status'] = stock_message
        
        # Add original price only if product is on sale (MRP > current price)
        if original_price is not None and original_price > clean_price:
            result['original_price'] = original_price
        
        return result
    
    def _extract_unit_price(self, price: float, volume_text: str) -> dict:
        """
        Normalize price to standard units (per kg, per L, per piece).
        
        Converts all weights to kg and volumes to liters for comparison.
        """
        if not volume_text:
            return {'price': price, 'unit': 'unit'}
        
        # Regex to find quantity and unit (e.g., "5" and "kg")
        match = re.search(r'(\d*\.?\d+)\s*([a-zA-Z]+)', volume_text)
        if not match:
            return {'price': price, 'unit': 'unit'}
        
        qty = float(match.group(1))
        unit = match.group(2).lower()
        
        # Normalization logic - standardize to international units
        if unit in ['kg']:
            return {'price': round(price / qty, 2), 'unit': 'kg'}
        
        elif unit in ['l', 'litre', 'liter', 'ltr']:
            return {'price': round(price / qty, 2), 'unit': 'L'}
        
        elif unit in ['gm', 'g']:
            # Convert grams to kg (500 gm = 0.5 kg)
            qty_kg = qty / 1000
            return {'price': round(price / qty_kg, 2), 'unit': 'kg'}
        
        elif unit in ['ml']:
            # Convert ml to liter
            qty_ltr = qty / 1000
            return {'price': round(price / qty_ltr, 2), 'unit': 'L'}
        
        elif 'pcs' in unit or 'pc' in unit:
            # For items sold by piece (eggs, etc.)
            return {'price': round(price / qty, 2), 'unit': 'pcs'}
        
        return {'price': price, 'unit': 'unit'}