"""
Shwapno Spider - Scrapes product data from shwapno.com

This spider inherits from BaseMarketSpider and implements
the site-specific parsing logic for Shwapno.
"""

import re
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
        # Shwapno uses Next.js with client-side hydration.
        # Data is embedded in the HTML in self.__next_f.push calls.
        # We use regex to extract the relevant JSON fields.
        
        # 1. Extract Price
        # Look for "priceValue":8.75
        price_match = re.search(r'"priceValue":\s*([\d\.]+)', response.text)
        if not price_match:
            logger.warning(f"No price found for: {response.url}")
            return None
            
        raw_price = float(price_match.group(1))
        
        # 2. Extract Stock Status
        # Look for "stockAvailability":"In-stock"
        stock_match = re.search(r'"stockAvailability":"([^"]+)"', response.text)
        stock_status_text = stock_match.group(1) if stock_match else "Unknown"
        
        in_stock = False
        if stock_status_text and "in-stock" in stock_status_text.lower():
            in_stock = True
            stock_status = "In Stock"
        elif "out" in stock_status_text.lower():
            stock_status = "Out of Stock"
        else:
            stock_status = stock_status_text
            
        # 3. Extract Volume/Unit
        # Look for "unit":"Piece" or similar
        unit_match = re.search(r'"unit":"([^"]+)"', response.text)
        unit_text = unit_match.group(1) if unit_match else None
        
        # Sometimes volume is in the name, e.g., "Rice 5 kg"
        # We can try to extract it from the product name if unit is generic
        # Look for "name":"Egg Loose"
        name_match = re.search(r'"name":"([^"]+)"', response.text)
        product_name = name_match.group(1) if name_match else ""
        
        volume = None
        if unit_text and unit_text.lower() not in ['unit', 'piece', 'pcs']:
             # If unit is specific like "kg", "L", etc.
             # We might need to find the quantity.
             # For now, let's assume if it says "kg", it's 1 kg unless specified in name.
             pass
        
        # Construct a volume string to pass to _extract_unit_price
        # If we found a unit like "Piece", and price is per piece.
        combined_volume_text = f"{unit_text}" if unit_text else ""
        
        # Check name for numbers + unit (e.g. "5 kg")
        # This regex looks for number followed by unit in the name
        name_vol_match = re.search(r'(\d+(?:\.\d+)?)\s*(kg|gm|g|l|ml|ltr|liter|pcs|piece)', product_name, re.IGNORECASE)
        if name_vol_match:
            combined_volume_text = f"{name_vol_match.group(1)} {name_vol_match.group(2)}"
            volume = combined_volume_text
        elif unit_text:
             volume = f"1 {unit_text}" # Default to 1 unit if not specified in name
        
        # Normalize
        clean_unit = self._extract_unit_price(raw_price, combined_volume_text)
        
        return {
            'raw_price': raw_price,
            'volume': volume,
            'normalized_price': clean_unit['price'],
            'unit': clean_unit['unit'],
            'in_stock': in_stock,
            'stock_status': stock_status
        }
    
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
            # Check for single unit words like "Piece" or "kg" implying 1
            if 'piece' in volume_text.lower() or 'pcs' in volume_text.lower():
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
        
        elif 'pcs' in unit or 'pc' in unit or 'piece' in unit:
            # For items sold by piece (eggs, etc.)
            return {'price': round(price / qty, 2), 'unit': 'pcs'}
        
        return {'price': price, 'unit': 'unit'}
