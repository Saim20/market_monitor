import requests
from scrapy.http import TextResponse
import re

url = "https://www.shwapno.com/chilli-green-6"

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
}

response = requests.get(url, headers=headers)
scrapy_response = TextResponse(url=url, body=response.text, encoding='utf-8')

# Get all text from the page
page_text = scrapy_response.css('body ::text').getall()

print("=== Searching for 'per' in page text ===")
for i, text in enumerate(page_text):
    text = text.strip()
    if 'per' in text.lower() and text:
        print(f"{i}: '{text}'")

print("\n=== Searching for price-related text ===")
for i, text in enumerate(page_text):
    text = text.strip()
    if '120' in text or '৳' in text:
        print(f"{i}: '{text}'")

print("\n=== Searching for kg/unit patterns ===")
for i, text in enumerate(page_text):
    text = text.strip()
    if re.search(r'(kg|gm|g|ml|l|ltr)', text, re.IGNORECASE):
        print(f"{i}: '{text}'")
