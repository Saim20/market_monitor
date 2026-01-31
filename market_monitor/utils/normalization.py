"""
Product data normalization utilities.

This module provides FALLBACK normalization when site-specific parsing fails.
Spiders should use their own parsing logic first and only fall back to these
regex-based helpers when volume/quantity data cannot be extracted from the page.

Data Quality Philosophy: 
- Prefer no data over corrupt data
- Site-specific selectors are always more reliable than regex
- These functions should be used sparingly
"""

import re
import logging
import hashlib
from typing import Optional, Dict, Union
from decimal import Decimal, InvalidOperation

logger = logging.getLogger(__name__)


def generate_content_hash(
    raw_name: str,
    quantity_amount: Union[float, str, None],
    quantity_unit: Optional[str]
) -> str:
    """
    Generate MD5 hash for shrinkflation detection.
    
    This hash is stored in scraped_items.content_hash and compared on each scrape.
    If the hash changes, it indicates the product content (name or quantity) has
    changed, which may indicate shrinkflation (same price, less quantity).
    
    Args:
        raw_name: Product name as shown on site
        quantity_amount: Numeric quantity (e.g., 5.0, 500)
        quantity_unit: Unit string (e.g., 'kg', 'gm')
        
    Returns:
        MD5 hex digest string (32 characters)
        
    Example:
        >>> generate_content_hash("ACI Pure Salt", 1.0, "kg")
        '7b8e8c7f9a...'  # 32 char hex string
        
        >>> generate_content_hash("ACI Pure Salt", 900, "gm")
        'a1b2c3d4e5...'  # Different hash - shrinkflation alert!
    """
    # Convert all inputs to strings, handling None values
    name_str = str(raw_name or '')
    amount_str = str(quantity_amount or '')
    unit_str = str(quantity_unit or '')
    
    # Create content string for hashing
    content_string = f"{name_str}{amount_str}{unit_str}"
    
    # Generate and return MD5 hash
    return hashlib.md5(content_string.encode('utf-8')).hexdigest()


def normalize_product_data(raw_name: str, price: float) -> Dict[str, Optional[float]]:
    """
    Extract quantity and unit from product name to calculate normalized price.
    
    This is a FALLBACK function. Use site-specific parsing first.
    Only call this when direct HTML extraction fails.
    
    Args:
        raw_name: Product name as shown on e-commerce site
                  Examples: "ACI Pure Miniket Rice 5kg"
                           "Rupchanda Soybean Oil 5 Liter"
                           "Radhuni Turmeric 200gm"
                           "Farm Fresh Eggs 12 pcs"
        price: Shelf price in BDT
        
    Returns:
        Dictionary with:
            - quantity_amount: Numeric quantity (e.g., 5.0, 0.2, 12.0)
            - quantity_unit: Unit string (e.g., 'kg', 'L', 'gm', 'pcs')
            - price_per_unit: Normalized price (e.g., 180.0 BDT/L)
            
        Returns None values if extraction fails (better than guessing)
        
    Examples:
        >>> normalize_product_data("Rupchanda Soybean Oil 5 Liter", 900.0)
        {'quantity_amount': 5.0, 'quantity_unit': 'L', 'price_per_unit': 180.0}
        
        >>> normalize_product_data("Radhuni Turmeric 200gm", 100.0)
        {'quantity_amount': 0.2, 'quantity_unit': 'kg', 'price_per_unit': 500.0}
        
        >>> normalize_product_data("Miniket Rice", 75.0)
        {'quantity_amount': 1.0, 'quantity_unit': 'kg', 'price_per_unit': 75.0}
    """
    if not raw_name or not price:
        logger.warning("normalize_product_data: Empty raw_name or price")
        return {
            'quantity_amount': None,
            'quantity_unit': None,
            'price_per_unit': None
        }
    
    # Extract quantity and unit using regex patterns
    # Patterns to match: "5kg", "5 kg", "500gm", "500 gm", "1.5L", "12 pcs", etc.
    
    # Pattern 1: Number + optional space + unit (most common)
    # Matches: "5kg", "5 kg", "500gm", "1.5L", "12pcs"
    pattern = r'(\d+\.?\d*)\s*(kg|kgs|gm|g|gram|grams|l|ltr|litre|liter|liters|ml|milliliter|milliliters|pcs|pc|piece|pieces|dozen)'
    
    match = re.search(pattern, raw_name, re.IGNORECASE)
    
    if not match:
        # If no quantity found, check for common bulk/loose indicators
        # "Loose Rice", "Bulk Flour" typically means per kg
        if any(word in raw_name.lower() for word in ['loose', 'bulk', 'standard']):
            logger.info(f"Detected loose/bulk product: {raw_name}, assuming 1 kg")
            return {
                'quantity_amount': 1.0,
                'quantity_unit': 'kg',
                'price_per_unit': round(price, 2)
            }
        
        # No quantity detected - cannot normalize
        logger.warning(f"No quantity/unit pattern found in: {raw_name}")
        return {
            'quantity_amount': None,
            'quantity_unit': None,
            'price_per_unit': None
        }
    
    quantity_str = match.group(1)
    unit_str = match.group(2).lower()
    
    try:
        quantity = float(quantity_str)
    except (ValueError, InvalidOperation):
        logger.error(f"Failed to parse quantity '{quantity_str}' from: {raw_name}")
        return {
            'quantity_amount': None,
            'quantity_unit': None,
            'price_per_unit': None
        }
    
    # Normalize units to standard forms
    normalized_unit, conversion_factor = _normalize_unit(unit_str, quantity)
    
    if not normalized_unit:
        logger.warning(f"Unknown unit '{unit_str}' in: {raw_name}")
        return {
            'quantity_amount': quantity,
            'quantity_unit': unit_str,
            'price_per_unit': None
        }
    
    # Calculate price per standard unit
    try:
        converted_quantity = quantity * conversion_factor
        if converted_quantity == 0:
            raise ValueError("Converted quantity is zero")
        price_per_unit = round(price / converted_quantity, 2)
    except (ZeroDivisionError, ValueError) as e:
        logger.error(f"Failed to calculate price_per_unit: {e}")
        return {
            'quantity_amount': quantity,
            'quantity_unit': normalized_unit,
            'price_per_unit': None
        }
    
    return {
        'quantity_amount': float(converted_quantity),  # Store as converted quantity
        'quantity_unit': normalized_unit,
        'price_per_unit': price_per_unit
    }


def _normalize_unit(unit_str: str, quantity: float) -> tuple[Optional[str], float]:
    """
    Convert extracted unit to standard form and provide conversion factor.
    
    Bangladesh context: Metric system (kg, L), not imperial (lb, oz, gallons)
    
    Args:
        unit_str: Extracted unit string (e.g., 'gm', 'ml', 'pcs')
        quantity: Quantity value for context
        
    Returns:
        Tuple of (normalized_unit, conversion_factor)
        - normalized_unit: Standard unit ('kg', 'L', 'pcs', 'dozen')
        - conversion_factor: Multiplier to convert to standard unit
        
    Examples:
        >>> _normalize_unit('gm', 500)
        ('kg', 0.001)  # 500gm = 500 * 0.001 = 0.5kg
        
        >>> _normalize_unit('kg', 5)
        ('kg', 1.0)  # Already standard
        
        >>> _normalize_unit('ml', 500)
        ('L', 0.001)  # 500ml = 500 * 0.001 = 0.5L
    """
    unit_lower = unit_str.lower().strip()
    
    # Weight units → kg (base)
    if unit_lower in ['kg', 'kgs']:
        return ('kg', 1.0)
    
    elif unit_lower in ['gm', 'g', 'gram', 'grams']:
        return ('kg', 0.001)  # 1 gram = 0.001 kg
    
    # Volume units → L (base)
    elif unit_lower in ['l', 'ltr', 'litre', 'liter', 'liters']:
        return ('L', 1.0)
    
    elif unit_lower in ['ml', 'milliliter', 'milliliters']:
        return ('L', 0.001)  # 1 ml = 0.001 L
    
    # Count units → pcs (base)
    elif unit_lower in ['pcs', 'pc', 'piece', 'pieces']:
        return ('pcs', 1.0)
    
    elif unit_lower in ['dozen']:
        return ('dozen', 1.0)
    
    # Unknown unit
    else:
        logger.warning(f"Unknown unit type: {unit_str}")
        return (None, 1.0)


def calculate_conversion_factor(
    from_quantity: float,
    from_unit: str,
    to_unit: str
) -> Optional[float]:
    """
    Calculate conversion factor between two units.
    
    Used when linking scraped_item to master_product with different base_units.
    
    Args:
        from_quantity: Quantity in source unit (e.g., 500)
        from_unit: Source unit (e.g., 'gm')
        to_unit: Target unit (e.g., 'kg')
        
    Returns:
        Conversion factor or None if units are incompatible
        
    Example:
        >>> calculate_conversion_factor(500, 'gm', 'kg')
        0.5  # 500gm = 0.5kg
        
        >>> calculate_conversion_factor(5, 'kg', 'kg')
        5.0  # 5kg = 5kg
        
        >>> calculate_conversion_factor(1, 'kg', 'L')
        None  # Incompatible units
    """
    # Normalize both units to standard form
    from_standard, from_factor = _normalize_unit(from_unit, from_quantity)
    to_standard, to_factor = _normalize_unit(to_unit, 1.0)
    
    if not from_standard or not to_standard:
        logger.error(f"Cannot normalize units: {from_unit} or {to_unit}")
        return None
    
    # Check if units are compatible (same standard unit)
    if from_standard != to_standard:
        logger.error(f"Incompatible units: {from_unit} ({from_standard}) vs {to_unit} ({to_standard})")
        return None
    
    # Calculate conversion
    # from_quantity * from_factor = quantity in standard unit
    # (quantity in standard unit) / to_factor = quantity in target unit
    converted_quantity = from_quantity * from_factor
    
    return float(converted_quantity)


def extract_quantity_from_volume_text(volume_text: str) -> Dict[str, Optional[float]]:
    """
    Extract quantity and unit from volume text (e.g., from spider output).
    
    This is a helper for processing volume text that spiders extracted
    but couldn't parse further.
    
    Args:
        volume_text: Volume string from spider (e.g., "5 kg", "500 ml")
        
    Returns:
        Dictionary with quantity_amount and quantity_unit
        
    Example:
        >>> extract_quantity_from_volume_text("5 kg")
        {'quantity_amount': 5.0, 'quantity_unit': 'kg'}
    """
    if not volume_text:
        return {'quantity_amount': None, 'quantity_unit': None}
    
    # Use same regex pattern as normalize_product_data
    pattern = r'(\d+\.?\d*)\s*(kg|kgs|gm|g|gram|grams|l|ltr|litre|liter|liters|ml|milliliter|milliliters|pcs|pc|piece|pieces|dozen)'
    match = re.search(pattern, volume_text, re.IGNORECASE)
    
    if not match:
        return {'quantity_amount': None, 'quantity_unit': None}
    
    try:
        quantity = float(match.group(1))
        unit = match.group(2).lower()
        
        # Normalize unit
        normalized_unit, conversion_factor = _normalize_unit(unit, quantity)
        if normalized_unit:
            # Convert to standard unit
            converted_quantity = quantity * conversion_factor
            return {
                'quantity_amount': float(converted_quantity),
                'quantity_unit': normalized_unit
            }
        else:
            return {
                'quantity_amount': quantity,
                'quantity_unit': unit
            }
    except (ValueError, InvalidOperation):
        return {'quantity_amount': None, 'quantity_unit': None}
