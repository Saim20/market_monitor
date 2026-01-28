import re
import requests
from scrapy.http import TextResponse

url = "https://www.shwapno.com/vaseline-petroleum-jelly-original-50ml-2"

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
}

print(f"Fetching: {url}\n")
response = requests.get(url, headers=headers)
scrapy_response = TextResponse(url=url, body=response.text, encoding='utf-8')

# Look for all script tags containing price data
script_contents = scrapy_response.css('script::text').getall()

print("=== Searching for price-related data in scripts ===\n")

for i, script in enumerate(script_contents):
    # Look for any price-related fields
    if 'price' in script.lower() and ('discount' in script.lower() or 'special' in script.lower() or 'sale' in script.lower() or 'original' in script.lower()):
        print(f"--- Script {i} (relevant section) ---")
        # Find sections with price data
        lines = script.split(',')
        for line in lines:
            if any(keyword in line.lower() for keyword in ['price', 'discount', 'sale', 'special', 'original', 'regular']):
                print(line.strip())
        print()

print("\n=== Searching for specific price patterns ===\n")

for script in script_contents:
    # Look for priceValue
    price_matches = re.findall(r'((?:regular|original|special|discount|sale)?[Pp]rice[^:]*:\s*[\d\.]+)', script)
    if price_matches:
        print("Price patterns found:")
        for match in price_matches[:10]:  # Limit to first 10
            print(f"  {match}")
    
    # Look for discount data
    discount_matches = re.findall(r'(discount[^:]*:\s*[^,}]+)', script, re.IGNORECASE)
    if discount_matches:
        print("\nDiscount patterns found:")
        for match in discount_matches[:10]:
            print(f"  {match}")
    
    # Look for special price fields
    special_matches = re.findall(r'(special[Pp]rice[^:]*:\s*[\d\.]+)', script)
    if special_matches:
        print("\nSpecial price patterns found:")
        for match in special_matches:
            print(f"  {match}")

print("\n=== Searching in JSON data structures ===\n")

for script in script_contents:
    # Look for priceValue with context
    if 'priceValue' in script:
        # Extract surrounding context
        matches = re.finditer(r'.{0,100}priceValue\\":\s*([\d\.]+).{0,100}', script)
        for match in matches:
            print(f"priceValue context: ...{match.group(0)}...")
            print()
    
    # Look for original/regular price patterns
    if any(keyword in script for keyword in ['originalPrice', 'regularPrice', 'listPrice']):
        matches = re.finditer(r'.{0,100}(original|regular|list)[Pp]rice\\"?:\s*([\d\.]+).{0,100}', script, re.IGNORECASE)
        for match in matches:
            print(f"Original price context: ...{match.group(0)}...")
            print()
