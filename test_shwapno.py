import sys
import os
import requests
import json
from scrapy.http import TextResponse

# Add project root to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from market_monitor.spiders.shwapno_spider import ShwapnoSpider

def test_shwapno_parsing(url: str):
    print(f"Testing Shwapno scraper for URL: {url}")
    
    # Headers to mimic a browser
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    
    try:
        # 1. Fetch the page
        print("Fetching page content...")
        response = requests.get(url, headers=headers)
        response.raise_for_status()
        
        # 2. Create Scrapy Response object
        # This allows us to use Scrapy's selectors and methods inside the spider
        scrapy_response = TextResponse(
            url=url,
            body=response.text,
            encoding='utf-8'
        )
        
        # 3. Instantiate spider and call parse_product
        spider = ShwapnoSpider()
        
        # Mock item data (normally comes from DB)
        mock_item_data = {
            'id': 'test-uuid',
            'url': url,
            'variety': 'Test'
        }
        
        print("Parsing product data...")
        result = spider.parse_product(scrapy_response, mock_item_data)
        
        if result:
            print("\n--- Scraped Data ---")
            print(json.dumps(result, indent=4))
            print("--------------------\n")
            
            # Calculate MRP (mimics base spider logic)
            raw_price = result.get('raw_price')
            original_price = result.get('original_price')
            mrp = original_price if original_price and original_price > raw_price else raw_price
            is_on_sale = mrp > raw_price
            
            print("\n--- Computed Fields (for DB) ---")
            print(f"price: ৳{raw_price}")
            print(f"mrp: ৳{mrp}")
            print(f"is_on_sale: {is_on_sale}")
            print("--------------------\n")
            
            if result['raw_price'] > 0:
                print(f"✅ Price extraction successful: ৳{raw_price}")
            else:
                print("❌ Price extracted but seems to be 0 or invalid.")
                
            if result.get('volume'):
                print(f"✅ Volume found: {result['volume']}")
            else:
                print("⚠️ No volume found.")
            
            if result.get('unit'):
                print(f"✅ Unit: {result['unit']}")
            
            if result.get('normalized_price'):
                print(f"✅ Normalized price: ৳{result['normalized_price']} per {result.get('unit', 'unit')}")
                
            if result['in_stock']:
                print("✅ Item marked as IN STOCK")
            else:
                print("ℹ️ Item marked as OUT OF STOCK")
            
            if is_on_sale:
                print(f"🔥 Product is ON SALE!")
                discount = mrp - raw_price
                discount_percent = (discount / mrp) * 100
                print(f"   MRP: ৳{mrp}, Sale Price: ৳{raw_price}")
                print(f"   Save: ৳{discount:.2f} ({discount_percent:.1f}% off)")
        else:
            print("❌ Failed to extract any data. parse_product returned None.")
            
    except Exception as e:
        print(f"❌ Error during test: {e}")

if __name__ == "__main__":
    # Test with the egg-loose URL or one from command line
    test_url = sys.argv[1] if len(sys.argv) > 1 else "https://www.shwapno.com/egg-loose"
    test_shwapno_parsing(test_url)
