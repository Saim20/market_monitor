import sys
import os
import requests
import json
from scrapy.http import TextResponse

# Add project root to path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from market_monitor.spiders.chaldal_spider import ChaldalSpider

def test_chaldal_parsing(url: str):
    print(f"Testing Chaldal scraper for URL: {url}")
    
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
        scrapy_response = TextResponse(
            url=url,
            body=response.text,
            encoding='utf-8'
        )
        
        # 3. Instantiate spider and call parse_product
        spider = ChaldalSpider()
        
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
            
            # Validation checks
            if result.get('raw_price'):
                print(f"✅ Price extraction successful!")
            else:
                print(f"❌ No price found")
            
            if result.get('volume'):
                print(f"✅ Volume found: {result['volume']}")
            else:
                print(f"⚠️  No volume extracted")
            
            if result.get('in_stock'):
                print(f"✅ Item marked as IN STOCK")
            else:
                print(f"⚠️  Item marked as OUT OF STOCK")
            
            if result.get('is_on_sale'):
                print(f"🔥 Product is ON SALE!")
                if result.get('original_price'):
                    discount = result['original_price'] - result['raw_price']
                    print(f"   Original: ৳{result['original_price']}, Now: ৳{result['raw_price']}, Save: ৳{discount}")
        else:
            print("\n❌ No data extracted - parser returned None")
            
    except Exception as e:
        print(f"\n❌ Error during test: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python test_chaldal.py <product_url>")
        sys.exit(1)
    
    test_url = sys.argv[1]
    test_chaldal_parsing(test_url)
