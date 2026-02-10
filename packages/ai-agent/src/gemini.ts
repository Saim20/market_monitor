/**
 * Google Gemini AI client for product analysis.
 * Uses Gemini 2.5 Flash - current stable, production-ready model (Feb 2026).
 * Best price-performance with multimodal support and wide API availability.
 */

import { GoogleGenerativeAI, type GenerativeModel } from "@google/generative-ai";
import type { ProductAnalysis } from "@market-monitor/shared";

export class GeminiClient {
  private model: GenerativeModel;
  private embeddingModel: GenerativeModel;

  constructor(apiKey?: string) {
    const key = apiKey ?? process.env.GOOGLE_AI_API_KEY;
    if (!key) {
      throw new Error(
        "Missing Google AI API key. Set GOOGLE_AI_API_KEY environment variable.",
      );
    }

    const genAI = new GoogleGenerativeAI(key);

    // Use gemini-2.5-flash (current stable, production-ready)
    // Available at v1 API endpoint (not beta)
    this.model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        temperature: 0.1,
        topP: 0.95,
        maxOutputTokens: 1024,
      },
    });

    // Use text-embedding-004 (current stable embedding model)
    this.embeddingModel = genAI.getGenerativeModel({
      model: "text-embedding-004",
    });
  }

  /**
   * Analyze a product and extract structured metadata.
   * Ported from Python ScraperAgent.analyze_product()
   */
  async analyzeProduct(
    rawName: string,
    quantityAmount: number,
    quantityUnit: string,
    source: string,
    existingContext: {
      brands: string[];
      categories: string[];
      subcategoriesFormatted: string;
    },
  ): Promise<ProductAnalysis> {
    const prompt = `Analyze this product and extract structured information:

Raw Product Name: ${rawName}
Quantity: ${quantityAmount} ${quantityUnit}
Source: ${source}

EXISTING DATABASE ENTITIES (for reference):
Brands: ${existingContext.brands.slice(0, 50).join(", ")}
Categories: ${existingContext.categories.join(", ")}
Subcategories by Category:
${existingContext.subcategoriesFormatted}

Extract the following in JSON format:
{
  "brand": "Brand name from existing brands if matches, or suggest new brand",
  "category": "Top-level category from existing categories if matches, or suggest new",
  "subcategory": "Subcategory from existing subcategories if matches, or suggest new",
  "variety": "Product variant (Miniket, Basmati, Red, Boneless, Lime Fresh, etc.) or null",
  "processing": "Processing type (Cut, Whole, Polished, Frozen, etc.) or null",
  "origin": "local or foreign (default: local for Bangladesh products)",
  "base_unit": "Standard unit: kg, L, pcs, dozen, or unit",
  "base_quantity": "Numeric package size (e.g., 5.0 for 5kg)",
  "suggested_name": "Clean descriptive product name preserving key details from original"
}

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

CRITICAL: Return ONLY valid JSON with double quotes, no markdown formatting, no code blocks, no extra text.`;

    const result = await this.model.generateContent(prompt);
    const text = result.response.text();

    return this.parseAnalysisResponse(text);
  }

  /**
   * Generate embedding vector for a text string.
   * Uses text-embedding-004 model (768 dimensions).
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const result = await this.embeddingModel.embedContent(text);
    return result.embedding.values;
  }

  /**
   * Generate embeddings for multiple texts in a batch.
   */
  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (const text of texts) {
      const embedding = await this.generateEmbedding(text);
      results.push(embedding);
    }
    return results;
  }

  /**
   * Parse and clean LLM JSON response.
   * Handles common formatting issues from LLM output.
   */
  private parseAnalysisResponse(text: string): ProductAnalysis {
    // Try direct parse
    try {
      return JSON.parse(text) as ProductAnalysis;
    } catch {
      // Continue with cleaning
    }

    // Clean and retry
    let cleaned = text;

    // Remove markdown code blocks
    cleaned = cleaned.replace(/```json\s*/g, "").replace(/```\s*$/g, "");

    // Extract JSON object
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace >= 0) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }

    // Remove trailing commas
    cleaned = cleaned.replace(/,(\s*[}\]])/g, "$1");

    // Fix unquoted property names
    cleaned = cleaned.replace(/(\{|,)\s*([a-zA-Z_]\w*)\s*:/g, '$1"$2":');

    try {
      return JSON.parse(cleaned) as ProductAnalysis;
    } catch {
      // Try extracting from markdown blocks
      const match = text.match(/```(?:json)?\s*(.*?)\s*```/s);
      if (match) {
        try {
          return JSON.parse(match[1]) as ProductAnalysis;
        } catch {
          // Fall through
        }
      }

      // Last resort: find any JSON-like object
      const objMatch = text.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/s);
      if (objMatch) {
        try {
          const lastCleaned = objMatch[0].replace(/,(\s*[}\]])/g, "$1");
          return JSON.parse(lastCleaned) as ProductAnalysis;
        } catch {
          // Fall through
        }
      }

      throw new Error(
        `Could not parse LLM response as JSON.\nResponse preview: ${text.slice(0, 300)}`,
      );
    }
  }
}
