import re
import requests
from scrapy.http import TextResponse

url = "https://chaldal.com/copy-of-kacha-morich-green-chilli-12-gm-100-gm"

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
}

print(f"Fetching: {url}\n")
response = requests.get(url, headers=headers)
scrapy_response = TextResponse(url=url, body=response.text, encoding='utf-8')

print("=== Looking for MRP/Original Price ===\n")

# Check all text content
all_text = scrapy_response.css('::text').getall()
for i, text in enumerate(all_text):
    text = text.strip()
    if 'mrp' in text.lower() or '৳ 20' in text or '20%' in text.lower():
        print(f"Text {i}: {text}")

print("\n=== Looking for price-related CSS selectors ===\n")

# Look for strikethrough prices (often used for original prices)
strikethrough = scrapy_response.css('s::text, del::text, strike::text, .strikethrough::text, .line-through::text').getall()
if strikethrough:
    print("Strikethrough text found:")
    for s in strikethrough:
        print(f"  {s.strip()}")

# Look for any elements containing "MRP"
mrp_elements = scrapy_response.css('*:contains("MRP")::text').getall()
if mrp_elements:
    print("\nElements containing 'MRP':")
    for elem in mrp_elements[:10]:
        print(f"  {elem.strip()}")

# Look for discount badges/labels
discount_elements = scrapy_response.css('*:contains("OFF")::text, *:contains("%")::text').getall()
if discount_elements:
    print("\nDiscount-related text:")
    for elem in discount_elements[:10]:
        text = elem.strip()
        if text and ('off' in text.lower() or '%' in text):
            print(f"  {text}")

print("\n=== Looking at price container ===\n")

# Find the main price
price_value = scrapy_response.css('span[itemprop="price"]::attr(content)').get()
print(f"Current price (itemprop): {price_value}")

# Look at surrounding HTML structure
price_container = scrapy_response.css('span[itemprop="price"]').xpath('..').get()
if price_container:
    print(f"\nPrice container HTML:\n{price_container[:500]}")

# Check for price wrapper/parent elements
price_section = scrapy_response.css('div.price, div.product-price, div.pricing').getall()
for i, section in enumerate(price_section[:3]):
    print(f"\nPrice section {i}:\n{section[:500]}")
