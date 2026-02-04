"""
AI Agent for automated scraped item creation and linking.
Uses local LLM via Ollama for product matching and classification.
"""

import os
import sys
import re
import json
import logging
from typing import Optional, Dict
from datetime import datetime

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from market_monitor.db.client import SupabaseClient
from market_monitor.spiders.chaldal_spider import ChaldalSpider
from market_monitor.spiders.shwapno_spider import ShwapnoSpider
from market_monitor.utils.normalization import generate_content_hash

logger = logging.getLogger(__name__)


class ScraperAgent:
    """AI agent for creating scraped items and linking to master products."""
    
    def __init__(self, model: str = "llama3.1:8b", test_mode: bool = False):
        """
        Initialize the AI agent.
        
        Args:
            model: Ollama model name to use
            test_mode: If True, don't write to database (dry run)
        """
        self.test_mode = test_mode
        self.model = model
        
        # Initialize Ollama client
        try:
            from langchain_ollama import OllamaLLM
            self.llm = OllamaLLM(model=model, temperature=0.1)
            logger.info(f"Initialized Ollama with model: {model}")
        except ImportError:
            raise ImportError(
                "langchain-ollama not installed. Run: pip install langchain-ollama"
            )
        
        # Initialize database client (only if not in test mode for writes)
        self.db = SupabaseClient() if not test_mode else None
        
        # Initialize spiders in test mode
        self.spiders = {
            'chaldal': ChaldalSpider(test_mode=True),
            'shwapno': ShwapnoSpider(test_mode=True)
        }
        
        logger.info(f"ScraperAgent initialized (test_mode={test_mode})")
    
    def detect_source(self, url: str) -> Optional[str]:
        """Detect which spider to use based on URL."""
        if 'chaldal.com' in url.lower():
            return 'chaldal'
        elif 'shwapno.com' in url.lower():
            return 'shwapno'
        return None
    
    def scrape_product_data(self, url: str) -> Dict:
        """Scrape product data using appropriate spider."""
        source = self.detect_source(url)
        if not source:
            raise ValueError(f"Unsupported URL: {url}. Only Chaldal and Shwapno are supported.")
        
        spider = self.spiders[source]
        
        # Fetch page content
        import requests
        from scrapy.http import TextResponse
        
        try:
            response = requests.get(url, headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }, timeout=10)
            response.raise_for_status()
        except Exception as e:
            raise Exception(f"Failed to fetch URL: {str(e)}")
        
        # Create Scrapy response
        scrapy_response = TextResponse(
            url=url,
            body=response.content,
            encoding='utf-8'
        )
        
        # Extract product data using spider (includes product name)
        mock_item = {'id': 'temp', 'url': url, 'variety': None}
        product_data = spider.parse_product(scrapy_response, mock_item)
        
        if not product_data:
            raise Exception("Failed to extract product data from page")
        
        # Get product name from spider result
        raw_name = product_data.get('product_name')
        if raw_name:
            raw_name = raw_name.strip()
            logger.info(f"   ✓ Extracted product name: '{raw_name}'")
        
        return {
            'source': source,
            'raw_name': raw_name,
            'raw_price': product_data.get('raw_price'),
            'normalized_price': product_data.get('normalized_price'),
            'in_stock': product_data.get('in_stock'),
            'volume': product_data.get('volume', ''),
            'unit': product_data.get('unit', 'unit'),
            'original_price': product_data.get('original_price'),
            'stock_status': product_data.get('stock_status', 'unknown'),
            'barcode': product_data.get('barcode')
        }
    
    def _get_existing_entities(self) -> Dict:
        """Fetch existing brands, categories, and subcategories from database for AI context."""
        if self.test_mode:
            # In test mode, return sample data
            return {
                'brands': ['ACI', 'Ahmed', 'Pran', 'Fresh', 'Radhuni', 'Teer', 'Chashi', 'Unbranded'],
                'categories': ['Staples', 'Vegetables', 'Protein', 'Dairy', 'Beverages', 'Cooking Essentials', 'Personal Care'],
                'subcategories_formatted': 'Staples: Rice, Oil, Dal, Flour\nCooking Essentials: Spices, Masala, Salt, Sugar\nProtein: Chicken, Fish, Meat\nVegetables: Onion, Potato, Tomato'
            }
        
        try:
            # Fetch all brands
            brands_response = self.db.client.table('brands').select('name').execute()
            brands = [b['name'] for b in brands_response.data]
            
            # Fetch all categories with subcategories
            categories_response = self.db.client.table('categories').select('id, name').execute()
            categories = [c['name'] for c in categories_response.data]
            
            # Fetch subcategories grouped by category
            subcategories_response = self.db.client.table('subcategories').select(
                'name, categories(name)'
            ).execute()
            
            # Format subcategories by category
            subcat_by_cat = {}
            for sc in subcategories_response.data:
                cat_name = sc.get('categories', {}).get('name', 'Unknown')
                if cat_name not in subcat_by_cat:
                    subcat_by_cat[cat_name] = []
                subcat_by_cat[cat_name].append(sc['name'])
            
            subcategories_formatted = '\n'.join([
                f"{cat}: {', '.join(subs)}" 
                for cat, subs in sorted(subcat_by_cat.items())
            ])
            
            return {
                'brands': brands,
                'categories': categories,
                'subcategories_formatted': subcategories_formatted
            }
        except Exception as e:
            logger.warning(f"Could not fetch existing entities: {str(e)}, using defaults")
            # Fallback to common Bangladesh product entities
            return {
                'brands': ['ACI', 'Ahmed', 'Pran', 'Fresh', 'Radhuni', 'Teer', 'Chashi', 'Unbranded'],
                'categories': ['Staples', 'Vegetables', 'Protein', 'Dairy', 'Beverages', 'Cooking Essentials', 'Personal Care'],
                'subcategories_formatted': 'Staples: Rice, Oil, Dal, Flour\nCooking Essentials: Spices, Masala, Salt, Sugar\nProtein: Chicken, Fish, Meat\nVegetables: Onion, Potato, Tomato'
            }
    
    def analyze_product(self, raw_name: str, quantity_amount: float, quantity_unit: str, source: str) -> Dict:
        """Use LLM to analyze product and extract metadata."""
        
        # Fetch existing brands, categories, subcategories from database for context
        existing_context = self._get_existing_entities()
        
        prompt = f"""Analyze this product and extract structured information:

Raw Product Name: {raw_name}
Quantity: {quantity_amount} {quantity_unit}
Source: {source}

EXISTING DATABASE ENTITIES (for reference):
Brands: {', '.join(existing_context['brands'][:50])}
Categories: {', '.join(existing_context['categories'])}
Subcategories by Category:
{existing_context['subcategories_formatted']}

Extract the following in JSON format:
{{
  "brand": "Brand name from existing brands if matches, or suggest new brand",
  "category": "Top-level category from existing categories if matches, or suggest new",
  "subcategory": "Subcategory from existing subcategories if matches, or suggest new",
  "variety": "Product variant (Miniket, Basmati, Red, Boneless, Lime Fresh, etc.) or null",
  "processing": "Processing type (Cut, Whole, Polished, Frozen, etc.) or null",
  "origin": "local or foreign (default: local for Bangladesh products)",
  "base_unit": "Standard unit: kg, L, pcs, dozen, or unit",
  "base_quantity": "Numeric package size (e.g., 5.0 for 5kg)",
  "suggested_name": "Clean descriptive product name preserving key details from original"
}}

BRAND DETECTION RULES (CRITICAL):
- Look at the FIRST word(s) in the product name - this is usually the brand
- Examples: "Vision Mosquito Bat" → brand: "Vision", "ACI Pure Rice" → brand: "ACI"
- Only use "Unbranded" if there is absolutely NO brand name visible
- If the brand is not in the existing list, suggest the new brand name
- For household items/electronics, the first word is almost always the brand
- Avoid generic terms as brands (e.g., "Deshi", "Quality", "Best").
- Fresh is the name of a brand, but it is not related to groceries being "fresh"

CATEGORY RULES:
- For household items (mosquito bat, cleaning supplies): suggest "Household" or "Home & Living"
- For electronics/appliances: suggest "Home Appliances" or "Electronics"
- ALWAYS provide both category AND subcategory - never leave subcategory as null/None
- If no perfect match in existing subcategories, suggest a new appropriate one

OTHER RULES:
- PREFER matching existing brands/categories from the database list above
- If brand exists in the list (case-insensitive), use exact spelling from list
- If category/subcategory exist in list, use exact spelling from list
- Default origin to "local" unless clearly imported (e.g., "Imported", "Foreign")
- base_unit should match quantity_unit after conversion (gm/g → kg, ml → L, pcs/pc/pieces → pcs)
- For single items (1 bat, 1 bottle), use base_unit: "pcs" and base_quantity: 1.0
- Convert units properly: 100 gm = 0.1 kg, 500 ml = 0.5 L, 1000 gm = 1 kg
- base_quantity is the CONVERTED amount in base units (e.g., 100 gm → base_quantity: 0.1, base_unit: kg)
- CRITICAL: Look at the quantity value - if it shows actual volume/weight (e.g., 500 ml, 5 kg), use that!
- If quantity is 1 piece but name has volume/weight, extract from name for base_unit/base_quantity
- If variety is unclear or not mentioned, set to null
- If processing is unclear or not mentioned, set to null

SUGGESTED NAME RULES (CRITICAL):
- Keep the suggested_name close to the original product name
- Preserve important details: brand, product type, variety/flavor, size
- Clean up but DON'T over-simplify - keep it descriptive and specific
- Good example: "Domex Lime Fresh Toilet Cleaner 750ml" (preserves all key info)
- Bad example: "Domex Household Cleaning Supplies 750ml" (too generic, lost product type and variety)
- For food: "ACI Pure Miniket Rice 5kg" not just "ACI Rice 5kg"
- For cleaners: "Domex Lime Fresh Toilet Cleaner 750ml" not just "Domex Cleaner 750ml"
- For electronics: "Vision Mosquito Killing Bat VIS-5615" not just "Vision Bat"

CRITICAL: Return ONLY valid JSON with double quotes, no markdown formatting, no code blocks, no extra text.
Example format:
{{"brand": "Ahmed", "category": "Cooking Essentials", "subcategory": "Spices"}}"""


        try:
            result = self.llm.invoke(prompt)
            logger.debug(f"LLM raw response: {result[:500]}")
            
            # Helper function to clean and fix common JSON issues
            def clean_json_string(text: str) -> str:
                """Fix common JSON formatting issues."""
                # Remove markdown code blocks
                text = re.sub(r'```json\s*', '', text)
                text = re.sub(r'```\s*$', '', text)
                
                # Remove any text before first { and after last }
                first_brace = text.find('{')
                last_brace = text.rfind('}')
                if first_brace >= 0 and last_brace >= 0:
                    text = text[first_brace:last_brace + 1]
                
                # Replace single quotes with double quotes (but not in contractions)
                text = re.sub(r"(?<!\w)'([^']*)'(?!\w)", r'"\1"', text)
                
                # Remove trailing commas before closing braces/brackets
                text = re.sub(r',(\s*[}\]])', r'\1', text)
                
                # Fix unquoted property names (common LLM mistake)
                text = re.sub(r'(\{|,)\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:', r'\1"\2":', text)
                
                return text.strip()
            
            # Try to parse JSON directly
            try:
                return json.loads(result)
            except json.JSONDecodeError as e1:
                logger.debug(f"Direct parse failed: {e1}")
                
                # Try with cleaned JSON
                try:
                    cleaned = clean_json_string(result)
                    return json.loads(cleaned)
                except json.JSONDecodeError as e2:
                    logger.debug(f"Cleaned parse failed: {e2}")
                    
                    # Extract JSON from markdown code blocks
                    match = re.search(r'```(?:json)?\s*(.*?)\s*```', result, re.DOTALL)
                    if match:
                        try:
                            cleaned = clean_json_string(match.group(1))
                            return json.loads(cleaned)
                        except json.JSONDecodeError:
                            pass
                    
                    # Look for JSON object pattern
                    match = re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', result, re.DOTALL)
                    if match:
                        try:
                            cleaned = clean_json_string(match.group(0))
                            return json.loads(cleaned)
                        except json.JSONDecodeError:
                            pass
                    
                    # If all parsing attempts fail, show detailed error
                    logger.error(f"LLM Response:\n{result}\n")
                    logger.error(f"Cleaned attempt:\n{cleaned}\n")
                    raise ValueError(
                        f"Could not parse LLM response as JSON after multiple attempts.\n"
                        f"Original error: {e1}\n"
                        f"Response preview: {result[:300]}"
                    )
        except Exception as e:
            logger.error(f"Failed to analyze product with LLM: {str(e)}")
            raise
    
    def find_matching_master_product(self, analysis: Dict) -> Optional[Dict]:
        """Search for existing master product using analyzed data."""
        if self.test_mode:
            # In test mode, simulate search (no DB access)
            logger.info("TEST MODE: Skipping database search for master product")
            return None
        
        # Get all master products with relationships
        response = self.db.client.table('master_products').select(
            '*, brands(*), subcategories(*, categories(*))'
        ).execute()
        
        # Fuzzy match logic
        for product in response.data:
            # Check core fields
            if (product['brands']['name'].lower() == analysis['brand'].lower() and
                product['subcategories']['name'].lower() == analysis['subcategory'].lower() and
                product['base_unit'] == analysis['base_unit'] and
                abs(float(product['base_quantity']) - float(analysis['base_quantity'])) < 0.01):
                
                # Check optional fields (variety)
                if analysis.get('variety'):
                    if not product.get('variety') or product['variety'].lower() != analysis['variety'].lower():
                        continue
                
                # Check optional fields (processing)
                if analysis.get('processing'):
                    if not product.get('processing') or product['processing'].lower() != analysis['processing'].lower():
                        continue
                
                # Check origin
                if product.get('origin', 'local') != analysis.get('origin', 'local'):
                    continue
                
                logger.info(f"Found matching master product: {product['name']}")
                return product
        
        logger.info("No matching master product found")
        return None
    
    def create_master_product(self, analysis: Dict) -> Dict:
        """Create new master product from analysis (or simulate in test mode)."""
        if self.test_mode:
            # In test mode, return mock data
            logger.info(f"TEST MODE: Would create master product: {analysis['suggested_name']}")
            return {
                'id': 'test-master-product-id',
                'name': analysis['suggested_name'],
                'brand_id': 'test-brand-id',
                'subcategory_id': 'test-subcategory-id',
                'base_unit': analysis['base_unit'],
                'base_quantity': analysis['base_quantity'],
                'variety': analysis.get('variety'),
                'processing': analysis.get('processing'),
                'origin': analysis.get('origin', 'local')
            }
        
        # Get or create brand
        brand = self.db.get_or_create_brand(analysis['brand'])
        logger.info(f"Brand: {brand['name']} (id: {brand['id']})")
        
        # Get or create category
        category = self.db.get_or_create_category(analysis['category'])
        logger.info(f"Category: {category['name']} (id: {category['id']})")
        
        # Get or create subcategory
        subcategory = self.db.get_or_create_subcategory(
            analysis['subcategory'],
            category['id']
        )
        logger.info(f"Subcategory: {subcategory['name']} (id: {subcategory['id']})")
        
        # Create master product
        master_product_data = {
            'name': analysis['suggested_name'],
            'brand_id': brand['id'],
            'subcategory_id': subcategory['id'],
            'base_unit': analysis['base_unit'],
            'base_quantity': analysis['base_quantity'],
            'origin': analysis.get('origin', 'local')
        }
        
        # Add optional fields
        if analysis.get('variety'):
            master_product_data['variety'] = analysis['variety']
        if analysis.get('processing'):
            master_product_data['processing'] = analysis['processing']
        
        response = self.db.client.table('master_products').insert(master_product_data).execute()
        master_product = response.data[0]
        
        logger.info(f"Created master product: {master_product['name']} (id: {master_product['id']})")
        return master_product
    
    def extract_true_quantity_from_name(self, raw_name: str) -> Optional[tuple]:
        """
        Extract actual volume/weight from product name.
        Used when site reports "1 piece" but name contains real measurement.
        
        Returns:
            (amount, unit) tuple or None if not found
            
        Examples:
            "Brand X Oil 500ml" → (500.0, "ml")
            "ACI Rice 5kg" → (5.0, "kg")
            "Vision Bat" → None
        """
        # Pattern matches: 500ml, 5kg, 1.5L, 750 gm, 2 kg, etc.
        patterns = [
            r'(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|liter)',  # Liquids
            r'(\d+(?:\.\d+)?)\s*(gm|g|gram|kg|kilogram)',  # Weights
            r'(\d+(?:\.\d+)?)\s*(pcs|pc|pieces|piece)',  # Explicit pieces
        ]
        
        for pattern in patterns:
            match = re.search(pattern, raw_name, re.IGNORECASE)
            if match:
                amount = float(match.group(1))
                unit = match.group(2).lower()
                logger.info(f"   ✓ Extracted from name: {amount} {unit}")
                return (amount, unit)
        
        return None
    
    def calculate_conversion_factor(
        self,
        quantity_amount: float,
        quantity_unit: str,
        base_unit: str
    ) -> float:
        """
        Calculate conversion factor from item quantity to master base unit.
        This returns the MULTIPLIER to convert the quantity, not the quantity itself.
        
        Examples:
        - 500gm → kg: returns 0.5 (500 * 0.001 = 0.5)
        - 750ml → L: returns 0.75 (750 * 0.001 = 0.75)
        - 0.75L → L: returns 0.75 (already in base unit)
        - 1kg → kg: returns 1.0 (same unit, same amount)
        """
        quantity_unit = quantity_unit.lower()
        base_unit_lower = base_unit.lower()
        
        # Weight conversions to kg
        if quantity_unit in ['gm', 'g', 'gram', 'grams'] and base_unit == 'kg':
            return quantity_amount / 1000
        
        # Volume conversions to L
        elif quantity_unit in ['ml', 'milliliter', 'milliliters'] and base_unit == 'L':
            return quantity_amount / 1000
        
        # Liter to liter (handle different spellings)
        elif quantity_unit in ['l', 'ltr', 'litre', 'liter'] and base_unit == 'L':
            return quantity_amount
        
        # Kilogram to kg
        elif quantity_unit in ['kg', 'kilogram', 'kilograms'] and base_unit == 'kg':
            return quantity_amount
        
        # Pieces to pieces
        elif quantity_unit in ['pcs', 'pc', 'pieces', 'piece'] and base_unit == 'pcs':
            return quantity_amount
        
        # Same unit - just return the quantity amount (already in base unit)
        elif quantity_unit == base_unit_lower:
            return quantity_amount
        
        # Fallback for unknown conversions
        else:
            logger.warning(f"Unknown unit conversion: {quantity_unit} → {base_unit}, using quantity as-is: {quantity_amount}")
            return quantity_amount
    
    def process_url(self, url: str, raw_name_override: str = None) -> Dict:
        """
        Main pipeline: scrape URL, analyze, link or create master product.
        
        Args:
            url: Product URL to scrape
            raw_name_override: Optional override for raw product name
        
        Returns:
            {
                'scraped_item_id': UUID or 'test-id',
                'master_product_id': UUID or 'test-id',
                'created_new_master': bool,
                'analysis': Dict with LLM analysis,
                'price': float,
                'mrp': float,
                'test_mode': bool
            }
        """
        logger.info(f"{'='*60}")
        logger.info(f"Processing URL: {url}")
        logger.info(f"Test Mode: {self.test_mode}")
        logger.info(f"{'='*60}")
        
        # Step 1: Scrape product data
        logger.info("📦 Step 1: Scraping product data...")
        scraped_data = self.scrape_product_data(url)
        source_name = scraped_data['source']
        logger.info(f"   ✓ Source: {source_name}")
        logger.info(f"   ✓ Price: ৳{scraped_data['raw_price']}")
        logger.info(f"   ✓ Volume: {scraped_data['volume']}")
        logger.info(f"   ✓ In Stock: {scraped_data['in_stock']}")
        
        # Parse quantity from volume field
        volume = scraped_data['volume']
        quantity_match = re.search(r'([\d.]+)\s*([a-zA-Z]+)', volume)
        if quantity_match:
            quantity_amount = float(quantity_match.group(1))
            quantity_unit = quantity_match.group(2).lower()
        else:
            quantity_amount = 1.0
            quantity_unit = scraped_data['unit'].lower()
        
        logger.info(f"   ✓ Parsed from page: {quantity_amount} {quantity_unit}")
        
        # SMART HANDLING: If site reports "pieces" but product name contains actual volume/weight
        if quantity_unit in ['pcs', 'pc', 'pieces', 'piece'] and quantity_amount == 1.0:
            # Try to extract true quantity from product name
            true_quantity = self.extract_true_quantity_from_name(raw_name)
            if true_quantity:
                old_unit = quantity_unit
                quantity_amount, quantity_unit = true_quantity
                logger.info(f"   🔧 Corrected: {1.0} {old_unit} → {quantity_amount} {quantity_unit} (from product name)")
            else:
                logger.info(f"   ℹ Keeping as: {quantity_amount} {quantity_unit} (no volume/weight found in name)")
        
        # Use raw name from scrape or override
        if raw_name_override:
            raw_name = raw_name_override
        elif scraped_data.get('raw_name'):
            raw_name = scraped_data['raw_name']
            logger.info(f"   ✓ Extracted name: {raw_name}")
        else:
            # Fallback: generate from URL
            raw_name = f"{source_name.title()} Product {quantity_amount} {quantity_unit}"
            logger.warning(f"   ⚠ Could not extract product name, using fallback")
        
        logger.info(f"   ✓ Raw name: {raw_name}")
        
        # Step 2: AI analysis
        logger.info("\n🤖 Step 2: Analyzing product with AI...")
        analysis = self.analyze_product(raw_name, quantity_amount, quantity_unit, source_name)
        logger.info(f"   ✓ Brand: {analysis['brand']}")
        logger.info(f"   ✓ Category: {analysis['category']} → {analysis['subcategory']}")
        logger.info(f"   ✓ Variety: {analysis.get('variety', 'N/A')}")
        logger.info(f"   ✓ Processing: {analysis.get('processing', 'N/A')}")
        logger.info(f"   ✓ Origin: {analysis.get('origin', 'local')}")
        logger.info(f"   ✓ Base Unit: {analysis['base_unit']}")
        logger.info(f"   ✓ Base Quantity: {analysis['base_quantity']}")
        logger.info(f"   ✓ Suggested name: {analysis['suggested_name']}")
        
        # Step 3: Search for existing master product
        logger.info("\n🔍 Step 3: Searching for matching master product...")
        master_product = self.find_matching_master_product(analysis)
        
        created_new = False
        if master_product:
            logger.info(f"   ✓ Found existing: {master_product.get('name', 'N/A')}")
        else:
            logger.info(f"   ℹ No match found")
            logger.info(f"\n🆕 Step 4: Creating new master product...")
            master_product = self.create_master_product(analysis)
            created_new = True
            logger.info(f"   ✓ Created: {master_product.get('name', 'N/A')}")
        
        # Step 4: Calculate conversion factor
        logger.info("\n🔢 Step 5: Calculating conversion factor...")
        conversion_factor = self.calculate_conversion_factor(
            quantity_amount,
            quantity_unit,
            master_product['base_unit']
        )
        logger.info(f"   ✓ Conversion: {conversion_factor} (from {quantity_amount}{quantity_unit} to {master_product['base_unit']})")
        
        # Step 5: Get source ID (or simulate in test mode)
        if not self.test_mode:
            logger.info("\n💾 Step 6: Creating scraped item in database...")
            source = self.db.get_source_by_spider_name(source_name)
            if not source:
                raise Exception(f"Source not found for spider: {source_name}")
            
            # Create scraped item
            scraped_item_data = {
                'url': url,
                'source_id': source['id'],
                'raw_name': raw_name,
                'master_product_id': master_product['id'],
                'quantity_amount': quantity_amount,
                'quantity_unit': quantity_unit,
                'conversion_factor': conversion_factor,
                'is_active': True
            }
            
            # Add barcode if available
            if scraped_data.get('barcode'):
                scraped_item_data['barcode'] = scraped_data['barcode']
            
            response = self.db.client.table('scraped_items').insert(scraped_item_data).execute()
            scraped_item = response.data[0]
            logger.info(f"   ✓ Scraped item created: {scraped_item['id']}")
            
            # Step 6: Insert initial price history
            logger.info("\n💰 Step 7: Inserting price history...")
            mrp = scraped_data.get('original_price') or scraped_data['raw_price']
            
            price_entry = {
                'scraped_item_id': scraped_item['id'],
                'price': scraped_data['raw_price'],
                'mrp': mrp,
                'normalized_price': scraped_data['normalized_price'],
                'stock_status': 'in_stock' if scraped_data['in_stock'] else 'out_of_stock',
                'scraped_at': datetime.now().isoformat()
            }
            
            self.db.client.table('price_history').insert(price_entry).execute()
            logger.info(f"   ✓ Price history inserted: ৳{scraped_data['raw_price']} (MRP: ৳{mrp})")
            
            # Step 7: Update content hash for shrinkflation detection
            logger.info("\n🔐 Step 8: Generating content hash...")
            content_hash = generate_content_hash(raw_name, quantity_amount, quantity_unit)
            self.db.client.table('scraped_items').update({
                'content_hash': content_hash
            }).eq('id', scraped_item['id']).execute()
            logger.info(f"   ✓ Content hash: {content_hash[:16]}...")
            
            scraped_item_id = scraped_item['id']
            master_product_id = master_product['id']
        else:
            # Test mode - simulate IDs
            logger.info("\n🧪 TEST MODE: Skipping database writes")
            scraped_item_id = 'test-scraped-item-id'
            master_product_id = master_product['id']
        
        logger.info(f"\n{'='*60}")
        logger.info("✅ SUCCESS! Product processed successfully")
        logger.info(f"{'='*60}\n")
        
        return {
            'scraped_item_id': scraped_item_id,
            'master_product_id': master_product_id,
            'created_new_master': created_new,
            'analysis': analysis,
            'price': scraped_data['raw_price'],
            'mrp': scraped_data.get('original_price') or scraped_data['raw_price'],
            'test_mode': self.test_mode,
            'conversion_factor': conversion_factor,
            'quantity': f"{quantity_amount} {quantity_unit}"
        }
