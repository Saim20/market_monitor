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

print("=== Looking for MRP Price Pattern ===\n")

# Get all text elements
all_text = scrapy_response.css('::text').getall()

# Look for MRP followed by price
for i, text in enumerate(all_text):
    if 'MRP' in text or 'mrp' in text.lower():
        print(f"Found MRP at index {i}: '{text.strip()}'")
        # Print next few text nodes
        for j in range(1, 5):
            if i+j < len(all_text):
                next_text = all_text[i+j].strip()
                if next_text:
                    print(f"  Next[{j}]: '{next_text}'")

print("\n=== Looking for CSS selectors near MRP ===\n")

# Look for the pricing section
price_sections = scrapy_response.css('.price, .pricing, .product-price, [class*="price"]')
for section in price_sections[:5]:
    text_content = ''.join(section.css('::text').getall())
    if 'MRP' in text_content or '16' in text_content or '20' in text_content:
        print(f"Found relevant section:")
        print(section.get()[:500])
        print()

# Look specifically for the discountedPrice area
discounted_sections = scrapy_response.css('.discountedPrice').xpath('..').getall()
if discounted_sections:
    print("=== Parent of discountedPrice ===\n")
    for section in discounted_sections[:2]:
        print(section[:800])
        print()
