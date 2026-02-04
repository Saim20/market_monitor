"""
Shwapno Spider - Scrapes product data from shwapno.com

This spider inherits from BaseMarketSpider and implements
the site-specific parsing logic for Shwapno.
"""

import re
import json
import logging
from typing import Optional
from .base_spider import BaseMarketSpider

logger = logging.getLogger(__name__)


class ShwapnoSpider(BaseMarketSpider):
    """Spider for scraping product data from Shwapno."""
    
    name = "shwapno"  # Must match sources.spider_name in database
    source_name = "Shwapno"
    
    def parse_product(self, response, item_data: dict) -> Optional[dict]:
        """
        Extract product data from Shwapno product page.
        
        Args:
            response: Scrapy response object
            item_data: Item metadata from database
            
        Returns:
            Dictionary with price and availability data
        """
        # Shwapno uses Next.js with server-side rendering.
        # Product data is embedded in script tags containing JSON data.
        
        # Extract all script tags and search for product data
        raw_price = None
        original_price = None
        stock_status_text = None
        unit_text = None
        product_name = None
        
        # Look for the product data in Next.js hydration scripts
        # The data is in self.__next_f.push() calls containing JSON
        # The fields are spread across a large JSON object, so we search for each separately
        script_contents = response.css('script::text').getall()
        
        for script in script_contents:
            # Search for price data including sale information
            # Look for the price object: {"oldPrice":"৳65","oldPriceValue":65,"price":"৳61","priceValue":61,...}
            if raw_price is None and 'priceValue' in script:
                price_match = re.search(r'priceValue\\":\s*([\d\.]+)', script)
                if price_match:
                    raw_price = float(price_match.group(1))
                
                # Check for old price (pre-discount price)
                old_price_match = re.search(r'oldPriceValue\\":\s*([\d\.]+)', script)
                if old_price_match:
                    original_price = float(old_price_match.group(1))
            
            # Search for stockAvailability
            if stock_status_text is None and 'stockAvailability' in script:
                stock_match = re.search(r'stockAvailability\\":\\"([^"]+)\\"', script)
                if stock_match:
                    stock_status_text = stock_match.group(1)
            
            # Search for unit - look for the product unit field near SKU/price info
            # This is more reliable than generic "unit" which might match UI strings
            if unit_text is None and 'unit\\":\\"' in script and 'sku\\":\\"' in script:
                # Try to find unit in the product context (near sku, price, etc)
                unit_match = re.search(r'\\"sku\\":\\"[^"]+\\"[^}]*\\"unit\\":\\"([^"]+)\\"', script)
                if not unit_match:
                    # Fallback to first occurrence
                    unit_match = re.search(r'\\"unit\\":\\"([^"]+)\\"', script)
                if unit_match:
                    unit_text = unit_match.group(1)
            
            # Product name extraction - DO NOT use this from script tags
            # The 'name' field in Next.js scripts matches metadata, not the product name
            # We'll extract from meta tags instead (see below)
            
            # Break early if we have all the data (except product_name)
            if raw_price and stock_status_text and unit_text:
                break
        
        # Extract product name from meta tags (more reliable than script tags)
        if product_name is None:
            # Try og:title first - format: "Shop {Product Name} at Shwapno.com"
            og_title = response.css('meta[property="og:title"]::attr(content)').get()
            if og_title:
                # Remove "Shop " prefix and " at Shwapno.com" suffix
                clean_title = og_title.replace('Shop ', '').replace(' at Shwapno.com', '').strip()
                if clean_title:
                    product_name = clean_title
                    logger.info(f"Extracted product name from og:title: {product_name}")
        
        # Fallback to twitter:title
        if product_name is None:
            twitter_title = response.css('meta[name="twitter:title"]::attr(content)').get()
            if twitter_title:
                clean_title = twitter_title.replace('Shop ', '').replace(' at Shwapno.com', '').strip()
                if clean_title:
                    product_name = clean_title
                    logger.info(f"Extracted product name from twitter:title: {product_name}")
        
        # Last resort: page title (but this has extra text)
        if product_name is None:
            page_title = response.css('title::text').get()
            if page_title:
                # Format: "Shop {Product Name} at Shwapno.com | Shwapno Online Grocery Shopping..."
                clean_title = page_title.split('|')[0].replace('Shop ', '').replace(' at Shwapno.com', '').strip()
                if clean_title:
                    product_name = clean_title
                    logger.info(f"Extracted product name from page title: {product_name}")
        
        if not raw_price:
            logger.warning(f"No price found for: {response.url}")
            return None
        
        # Parse stock status
        in_stock = False
        if stock_status_text and "in-stock" in stock_status_text.lower():
            in_stock = True
            stock_status = "In Stock"
        elif stock_status_text and "out" in stock_status_text.lower():
            stock_status = "Out of Stock"
        else:
            stock_status = stock_status_text or "Unknown"
        
        # Parse volume/unit
        # Construct a volume string to pass to _extract_unit_price
        combined_volume_text = f"{unit_text}" if unit_text else ""
        volume = None
        
        # Clean up template placeholders from unit text
        if unit_text:
            clean_unit_text = re.sub(r'\{[^}]*\}', '', unit_text).strip()
        else:
            clean_unit_text = ""
        
        # PRIORITY 1: Extract unit from productUomOptions in JSON data (MOST ACCURATE)
        # Look for "productUomOptions":[{"name":"1kg","isPreSelected":true...
        # This reflects the actual product variant selected on the page
        uom_unit_text = None
        for script in script_contents:
            if 'productUomOptions' in script and 'isPreSelected' in script:
                # Try to extract the selected UOM option name
                # Look for pattern like: "name":"1kg","unitValue":1000,"isPreSelected":true
                uom_match = re.search(r'\\"name\\":\\"([^"]+)\\"[^}]*\\"isPreSelected\\":true', script)
                if uom_match:
                    uom_unit_text = uom_match.group(1)
                    break
        
        # If we found UOM unit text (e.g., "1kg", "500gm"), use it
        if uom_unit_text:
            # Extract quantity and unit from UOM text (e.g., "1kg" -> "1 kg")
            uom_vol_match = re.search(r'(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece|pc)', uom_unit_text, re.IGNORECASE)
            if uom_vol_match:
                combined_volume_text = f"{uom_vol_match.group(1)} {uom_vol_match.group(2)}"
                volume = combined_volume_text
                logger.info(f"Extracted volume from UOM: {volume}")
                logger.info(f"Extracted volume from UOM: {volume}")
        
        # PRIORITY 2: Extract "per XYZ" format from visible page content
        # Look for patterns like "per 1kg", "per kg", "per 500g", etc.
        if not volume:
            per_unit_match = None
            page_text = response.css('body ::text').getall()
            for text in page_text:
                text = text.strip()
                # Match "per X unit" or "per unit" patterns
                per_match = re.search(r'per\s+(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece)', text, re.IGNORECASE)
                if per_match:
                    per_unit_match = per_match
                    break
                # Also check for just "per unit" without number (implies "per 1 unit")
                per_match_simple = re.search(r'per\s+(kg|gm|g|l|ml|ltr|liter|pcs|piece)', text, re.IGNORECASE)
                if per_match_simple:
                    # Create a match object with quantity = 1
                    per_unit_match = per_match_simple
                    break
            
            # If we found "per X unit" pattern, use it
            if per_unit_match:
                if len(per_unit_match.groups()) == 2:  # Has quantity and unit
                    quantity = per_unit_match.group(1)
                    unit_name = per_unit_match.group(2)
                    combined_volume_text = f"{quantity} {unit_name}"
                    volume = combined_volume_text
                    logger.info(f"Extracted volume from 'per' text: {volume}")
                else:  # Only has unit (implies "per 1 unit")
                    unit_name = per_unit_match.group(1)
                    combined_volume_text = f"1 {unit_name}"
                    volume = combined_volume_text
                    logger.info(f"Extracted volume from 'per' text: {volume}")
        
        # PRIORITY 3: Check product name for numbers + unit (e.g. "5 kg")
        if not volume and product_name:
            name_vol_match = re.search(r'(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece)', product_name, re.IGNORECASE)
            if name_vol_match:
                combined_volume_text = f"{name_vol_match.group(1)} {name_vol_match.group(2)}"
                volume = combined_volume_text
                logger.info(f"Extracted volume from product name: {volume}")
            elif clean_unit_text:
                volume = f"1 {clean_unit_text}"  # Default to 1 unit if not specified in name
                combined_volume_text = volume
                logger.info(f"Defaulting to 1 {clean_unit_text}")
        elif not volume and clean_unit_text:
            volume = f"1 {clean_unit_text}"
            combined_volume_text = volume
            logger.info(f"Defaulting to 1 {clean_unit_text}")
        
        # Normalize
        clean_unit = self._extract_unit_price(raw_price, combined_volume_text)
        
        # Build result dict with required fields
        # Note: volume/unit are static properties of scraped_item, not stored in price_history
        # MRP calculation and stock_status ENUM conversion handled by base spider
        result = {
            'product_name': product_name,
            'raw_price': raw_price,
            'volume': volume or combined_volume_text or '',
            'normalized_price': clean_unit['price'],
            'unit': clean_unit['unit'],
            'in_stock': in_stock,
        }
        
        # Add optional stock_status for limited availability detection
        if stock_status and 'limited' in stock_status.lower():
            result['stock_status'] = stock_status
        
        # Add original price only if product is on sale (MRP > current price)
        if original_price is not None and original_price > raw_price:
            result['original_price'] = original_price
        
        return result
    
    def _extract_unit_price(self, price: float, volume_text: str) -> dict:
        """
        Normalize price to standard units (per kg, per L, per piece).
        
        Converts all weights to kg and volumes to liters for comparison.
        """
        if not volume_text:
            return {'price': price, 'unit': 'unit'}
        
        # Clean up template placeholders
        volume_text = re.sub(r'\{[^}]*\}', '', volume_text).strip()
        
        # Regex to find quantity and unit (e.g., "5" and "kg")
        match = re.search(r'(\d*\.?\d+)\s*([a-zA-Z]+)', volume_text)
        if not match:
            # Check for single unit words like "Piece" or "kg" implying 1
            volume_lower = volume_text.lower()
            if any(word in volume_lower for word in ['piece', 'pcs', 'pc', 'per']):
                return {'price': price, 'unit': 'pcs'}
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
        
        elif unit in ['pcs', 'pc', 'piece', 'per']:
            # For items sold by piece (eggs, etc.)
            return {'price': round(price / qty, 2), 'unit': 'pcs'}
        
        return {'price': price, 'unit': 'unit'}
