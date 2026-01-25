import scrapy
import re
from datetime import datetime

class ChaldalSpider(scrapy.Spider):
    name = "chaldal_sniper"
    
    # METHOD: Structured data collection with predefined categories and brands.
    # Each item has a category, subcategory, brand, and variety mapped to its URL.
    # Only prices and stock status are scraped; categories/brands are predefined.
    items = [
        {
            'url': 'https://chaldal.com/miniket-rice-standard-boiled-50-gm-5-kg',
            'brand': None,  # Generic/unbranded
            'category': 'Staples',
            'subcategory': 'Rice',
            'variety': 'Miniket'
        },
        {
            'url': 'https://chaldal.com/rupchanda-soyabean-oil-5-ltr-5',
            'brand': 'Rupchanda',
            'category': 'Cooking Essentials',
            'subcategory': 'Oil',
            'variety': 'Soyabean'
        },
        {
            'url': 'https://chaldal.com/lal-peyaj-onion-red-50-gm-1-kg',
            'brand': None,  # Fresh produce/unbranded
            'category': 'Vegetables',
            'subcategory': 'Onion',
            'variety': 'Red'
        },
        {
            'url': 'https://chaldal.com/tatka-egg-pack-12-pcs',
            'brand': 'Tatka',
            'category': 'Protein',
            'subcategory': 'Eggs',
            'variety': 'Brown'
        },
    ]

    def start_requests(self):
        """Generate requests for each item with metadata attached."""
        for item in self.items:
            yield scrapy.Request(
                url=item['url'],
                callback=self.parse,
                meta={'item_data': item}  # Pass item metadata to parser
            )

    def parse(self, response):
        """Parse product page and combine with predefined metadata."""
        # Retrieve predefined item data from request metadata
        item_data = response.meta['item_data']
        
        # Extract volume from the span that immediately follows the h1
        # Structure: <h1>Product Name</h1><span>12 pcs</span>
        volume_text = response.css('div.nameAndSubtext span::text').get()
        
        # Extract price from structured data (itemprop="price")
        # First try the content attribute which has exact price
        price_value = response.css('span[itemprop="price"]::attr(content)').get()
        if not price_value:
            # Fallback to text content
            price_value = response.css('span[itemprop="price"] span::text').get()
        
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
        
        # Also check for "Sorry! Limited quantity available" messages
        if response.css('::text').re(r'Sorry.*Limited quantity available'):
            stock_message = "Limited Quantity Available"
        
        if price_value:
            clean_price = float(price_value)
            clean_unit = self.extract_unit_price(clean_price, volume_text)
            
            yield {
                # Predefined item metadata (not scraped)
                'brand': item_data['brand'],
                'category': item_data['category'],
                'subcategory': item_data['subcategory'],
                'variety': item_data['variety'],
                
                # Scraped pricing data
                'raw_price': clean_price,
                'volume': volume_text.strip() if volume_text else None,
                'normalized_price': clean_unit['price'],  # Price per 1 KG/L/PC
                'unit': clean_unit['unit'],
                
                # Scraped availability data
                'in_stock': in_stock,
                'stock_status': stock_message,
                
                # Metadata
                'url': response.url,
                'source': 'Chaldal',
                'timestamp': datetime.now().isoformat()
            }

    def extract_unit_price(self, price, volume_text):
        # THE MATH ENGINE: Converts everything to Per KG / Per Liter
        if not volume_text: return {'price': price, 'unit': 'unit'}
        
        # Regex to find the number and the unit (e.g., "5" and "kg")
        match = re.search(r'(\d*\.?\d+)\s*([a-zA-Z]+)', volume_text)
        if not match: return {'price': price, 'unit': 'unit'}
        
        qty = float(match.group(1))
        unit = match.group(2).lower()
        
        # Normalization Logic - Using international standard units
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
            # Standardize to Price Per 1 Piece for easy math.
            return {'price': round(price / qty, 2), 'unit': 'pcs'}
            
        return {'price': price, 'unit': 'unit'}