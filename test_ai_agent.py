#!/usr/bin/env python3
"""
Test script for AI Agent.
Tests the complete pipeline in test mode (no database writes).
"""

import sys
import os
from dotenv import load_dotenv

# Load environment
load_dotenv()

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ai_agent.scraper_agent import ScraperAgent


def test_chaldal_url():
    """Test with a Chaldal product URL."""
    print("=" * 80)
    print("TEST: Chaldal Product")
    print("=" * 80)
    
    # Example Chaldal URL - replace with a real one
    test_url = input("\nEnter Chaldal product URL: ").strip()
    
    if not test_url:
        print("❌ No URL provided, skipping")
        return
    
    try:
        # Initialize agent in test mode
        agent = ScraperAgent(test_mode=True)
        
        # Process the URL
        result = agent.process_url(test_url)
        
        print("\n" + "=" * 80)
        print("✅ TEST PASSED!")
        print("=" * 80)
        print(f"\nScraped Item ID: {result['scraped_item_id']}")
        print(f"Master Product ID: {result['master_product_id']}")
        print(f"Created New Master: {result['created_new_master']}")
        print(f"Price: ৳{result['price']}")
        print(f"MRP: ৳{result['mrp']}")
        print(f"\nSuggested Name: {result['analysis']['suggested_name']}")
        print(f"Brand: {result['analysis']['brand']}")
        print(f"Category: {result['analysis']['category']} → {result['analysis']['subcategory']}")
        
    except Exception as e:
        print(f"\n❌ TEST FAILED: {str(e)}")
        import traceback
        traceback.print_exc()


def test_shwapno_url():
    """Test with a Shwapno product URL."""
    print("\n" + "=" * 80)
    print("TEST: Shwapno Product")
    print("=" * 80)
    
    # Example Shwapno URL - replace with a real one
    test_url = input("\nEnter Shwapno product URL: ").strip()
    
    if not test_url:
        print("❌ No URL provided, skipping")
        return
    
    try:
        # Initialize agent in test mode
        agent = ScraperAgent(test_mode=True)
        
        # Process the URL
        result = agent.process_url(test_url)
        
        print("\n" + "=" * 80)
        print("✅ TEST PASSED!")
        print("=" * 80)
        print(f"\nScraped Item ID: {result['scraped_item_id']}")
        print(f"Master Product ID: {result['master_product_id']}")
        print(f"Created New Master: {result['created_new_master']}")
        print(f"Price: ৳{result['price']}")
        print(f"MRP: ৳{result['mrp']}")
        print(f"\nSuggested Name: {result['analysis']['suggested_name']}")
        print(f"Brand: {result['analysis']['brand']}")
        print(f"Category: {result['analysis']['category']} → {result['analysis']['subcategory']}")
        
    except Exception as e:
        print(f"\n❌ TEST FAILED: {str(e)}")
        import traceback
        traceback.print_exc()


def check_ollama():
    """Check if Ollama is running and model is available."""
    import requests
    
    print("\n🔍 Checking Ollama setup...")
    
    # Check if Ollama service is running
    try:
        response = requests.get("http://localhost:11434/api/tags", timeout=3)
        response.raise_for_status()
        models = response.json()
        
        # Check if llama3.1:8b is available
        model_names = [m.get('name', '') for m in models.get('models', [])]
        
        if 'llama3.1:8b' in model_names:
            print("✅ Ollama is running")
            print("✅ Model llama3.1:8b is available")
            return True
        else:
            print("❌ Ollama is running but llama3.1:8b model not found")
            print("\n📥 Please download the model:")
            print("   ollama pull llama3.1:8b")
            print("\nAvailable models:", ', '.join(model_names) if model_names else "None")
            return False
            
    except requests.exceptions.ConnectionError:
        print("❌ Cannot connect to Ollama service")
        print("\n🚀 Please start Ollama in a separate terminal:")
        print("   ollama serve")
        print("\nThen download the model:")
        print("   ollama pull llama3.1:8b")
        return False
    except requests.exceptions.Timeout:
        print("❌ Ollama service is not responding (timeout)")
        print("\n🚀 Please start Ollama in a separate terminal:")
        print("   ollama serve")
        return False
    except Exception as e:
        print(f"❌ Error checking Ollama: {str(e)}")
        return False


def main():
    print("\n🤖 AI Agent Test Suite")
    print("=" * 80)
    print("This will test the AI agent in TEST MODE (no database writes)")
    print("=" * 80)
    
    # Check Ollama setup
    if not check_ollama():
        print("\n" + "=" * 80)
        print("⚠️  Cannot proceed without Ollama setup")
        print("=" * 80)
        return
    
    while True:
        print("\n" + "=" * 80)
        print("Select test:")
        print("1. Test Chaldal URL")
        print("2. Test Shwapno URL")
        print("3. Exit")
        print("=" * 80)
        
        choice = input("\nEnter choice (1-3): ").strip()
        
        if choice == "1":
            test_chaldal_url()
        elif choice == "2":
            test_shwapno_url()
        elif choice == "3":
            print("\n👋 Goodbye!")
            break
        else:
            print("❌ Invalid choice")


if __name__ == "__main__":
    main()
