#!/usr/bin/env python3
"""
Seed script to populate initial data in Supabase.

This script helps you set up the initial categories, brands, and items
for the Market Monitor system. Run this once after creating the database.

Usage:
    python seed_data.py
"""

import os
import sys
from datetime import datetime

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from market_monitor.db import SupabaseClient


def load_env_file():
    """Load environment variables from .env file if it exists."""
    env_file = os.path.join(os.path.dirname(__file__), '.env')
    if os.path.exists(env_file):
        print("Loading environment from .env file")
        with open(env_file) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, value = line.split('=', 1)
                    os.environ.setdefault(key.strip(), value.strip())


def seed_sources(db: SupabaseClient):
    """Seed the sources table."""
    sources = [
        {
            'name': 'Chaldal',
            'base_url': 'https://chaldal.com',
            'spider_name': 'chaldal'
        },
        # Add more sources here as you build spiders
    ]
    
    print("\n📦 Seeding sources...")
    for source in sources:
        try:
            existing = db.client.table('sources').select('*').eq('spider_name', source['spider_name']).execute()
            if existing.data:
                print(f"  ✓ Source '{source['name']}' already exists")
            else:
                db.client.table('sources').insert(source).execute()
                print(f"  + Created source: {source['name']}")
        except Exception as e:
            print(f"  ✗ Error creating source {source['name']}: {e}")


def seed_categories(db: SupabaseClient):
    """Seed categories and subcategories."""
    categories = {
        'Staples': ['Rice', 'Flour', 'Pulses', 'Sugar'],
        'Cooking Essentials': ['Oil', 'Spices', 'Salt'],
        'Vegetables': ['Onion', 'Potato', 'Tomato', 'Green Vegetables'],
        'Protein': ['Eggs', 'Chicken', 'Fish', 'Beef'],
        'Dairy': ['Milk', 'Butter', 'Cheese', 'Yogurt'],
    }
    
    print("\n📁 Seeding categories and subcategories...")
    for category_name, subcategories in categories.items():
        try:
            # Get or create category
            cat = db.get_or_create_category(category_name)
            print(f"  ✓ Category: {category_name}")
            
            # Create subcategories
            for subcat_name in subcategories:
                db.get_or_create_subcategory(subcat_name, cat['id'])
                print(f"    - {subcat_name}")
        except Exception as e:
            print(f"  ✗ Error with category {category_name}: {e}")


def seed_brands(db: SupabaseClient):
    """Seed common brands."""
    brands = [
        'Unbranded',  # For generic/fresh produce items
        'Rupchanda',
        'Tatka',
        'Fresh',
        'Teer',
        'Radhuni',
        'ACI',
        'Pran',
        'Danish',
        'Milk Vita',
    ]
    
    print("\n🏷️  Seeding brands...")
    for brand_name in brands:
        try:
            db.get_or_create_brand(brand_name)
            print(f"  ✓ {brand_name}")
        except Exception as e:
            print(f"  ✗ Error creating brand {brand_name}: {e}")


def seed_sample_items(db: SupabaseClient):
    """Seed sample items for Chaldal."""
    print("\n🛒 Seeding sample items...")
    
    # Get Chaldal source
    source = db.get_source_by_spider_name('chaldal')
    if not source:
        print("  ✗ Chaldal source not found. Run seed_sources first.")
        return
    
    # Define sample items
    items = [
        {
            'url': 'https://chaldal.com/miniket-rice-standard-boiled-50-gm-5-kg',
            'variety': 'Miniket',
            'brand': 'Unbranded',
            'category': 'Staples',
            'subcategory': 'Rice'
        },
        {
            'url': 'https://chaldal.com/rupchanda-soyabean-oil-5-ltr-5',
            'variety': 'Soyabean',
            'brand': 'Rupchanda',
            'category': 'Cooking Essentials',
            'subcategory': 'Oil'
        },
        {
            'url': 'https://chaldal.com/lal-peyaj-onion-red-50-gm-1-kg',
            'variety': 'Red',
            'brand': 'Unbranded',
            'category': 'Vegetables',
            'subcategory': 'Onion'
        },
        {
            'url': 'https://chaldal.com/tatka-egg-pack-12-pcs',
            'variety': 'Brown',
            'brand': 'Tatka',
            'category': 'Protein',
            'subcategory': 'Eggs'
        },
    ]
    
    for item in items:
        try:
            # Check if item already exists
            existing = db.client.table('items').select('*').eq('url', item['url']).execute()
            if existing.data:
                print(f"  ✓ Item already exists: {item['url'][:50]}...")
                continue
            
            # Get brand
            brand = db.get_or_create_brand(item['brand'])
            
            # Get category and subcategory
            category = db.get_or_create_category(item['category'])
            subcategory = db.get_or_create_subcategory(item['subcategory'], category['id'])
            
            # Create item
            db.create_item(
                url=item['url'],
                source_id=source['id'],
                brand_id=brand['id'],
                subcategory_id=subcategory['id'],
                variety=item['variety']
            )
            print(f"  + Created item: {item['subcategory']} ({item['variety']})")
            
        except Exception as e:
            print(f"  ✗ Error creating item: {e}")


def main():
    """Main entry point."""
    print("=" * 50)
    print("Market Monitor - Database Seed Script")
    print("=" * 50)
    
    # Load environment
    load_env_file()
    
    # Validate environment
    if not os.environ.get('SUPABASE_URL') or not os.environ.get('SUPABASE_SECRET_KEY'):
        print("\n❌ Error: Missing SUPABASE_URL or SUPABASE_SECRET_KEY")
        print("Create a .env file with your Supabase credentials")
        return 1
    
    # Initialize client
    try:
        db = SupabaseClient()
        print("\n✓ Connected to Supabase")
    except Exception as e:
        print(f"\n❌ Failed to connect to Supabase: {e}")
        return 1
    
    # Run seed functions
    seed_sources(db)
    seed_categories(db)
    seed_brands(db)
    seed_sample_items(db)
    
    print("\n" + "=" * 50)
    print("✓ Seeding complete!")
    print("=" * 50)
    print("\nNext steps:")
    print("1. Add more items to the 'items' table in Supabase")
    print("2. Run the scraper: python run_scraper.py")
    
    return 0


if __name__ == '__main__':
    sys.exit(main())
