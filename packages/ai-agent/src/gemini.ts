/**
 * Google Gemini AI client for product analysis.
 * Uses gemini-2.5-flash for text generation and gemini-embedding-001 for embeddings.
 * Both are current stable, production-ready models (Feb 2026).
 */

import { GoogleGenerativeAI, type GenerativeModel, SchemaType } from "@google/generative-ai";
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
        maxOutputTokens: 4096,
        responseMimeType: "application/json",  // ✅ Guaranteed valid JSON output
        responseSchema: {  // ✅ Schema enforcement - no more parsing errors
          type: SchemaType.OBJECT,
          properties: {
            brand: { type: SchemaType.STRING },
            category: { type: SchemaType.STRING },
            subcategory: { type: SchemaType.STRING },
            variety: { type: SchemaType.STRING, nullable: true },
            processing: { type: SchemaType.STRING, nullable: true },
            origin: { type: SchemaType.STRING, enum: ["local", "foreign"] },
            base_unit: { type: SchemaType.STRING, enum: ["kg", "L", "pcs", "dozen", "unit"] },
            base_quantity: { type: SchemaType.NUMBER },
            suggested_name: { type: SchemaType.STRING }
          },
          required: ["brand", "category", "subcategory", "origin", "base_unit", "base_quantity", "suggested_name"]
        }
      },
    });

    // Use gemini-embedding-001 (current stable embedding model)
    // Supports 768-3072 dimensions with Matryoshka Representation Learning
    this.embeddingModel = genAI.getGenerativeModel({
      model: "gemini-embedding-001",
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
    // Escape special characters to prevent prompt injection
    const escapedRawName = rawName.replace(/[\\"]/g, "\\$&").slice(0, 200);
    const escapedSource = source.replace(/[\\"]/g, "\\$&");

    const prompt = `Analyze this product and extract structured information:

Raw Product Name: ${escapedRawName}
Quantity: ${quantityAmount} ${quantityUnit}
Source: ${escapedSource}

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
- Most products have a brand (manufacturer) - look for it in the product name
- FIRST check: Does the product name start with a known brand? If yes, use exact spelling from list
- SECOND check: Does the name mention ANY brand-like term in the first 1-2 words?
  - Examples: "Vision Mosquito Bat" → "Vision", "ACI Pure Rice" → "ACI", "Pran Juice" → "Pran"
- THIRD check: For generic/loose items with no brand (e.g., "Dried Chillies", "Fresh Onions", "Red Lentils")
  - If it's a staple/commodity product: use "Unbranded" (these are sold loose, no specific brand)
  - Generic/loose products: Onions, Potatoes, Chillies, Dal, Rice (bulk), Spices (loose), Vegetables, Fish (loose)
- FOURTH check: If brand found but not in existing list, suggest it anyway (new brand is fine)
- For branded household/electronics items: first word is almost always the brand
- For food/grocery items: if not a known brand and not a commodity, still try to identify any manufacturer name
- Avoid mistaking adjectives as brands (e.g., "Deshi Rice" - "Deshi" is quality descriptor, not brand)
- Special case: "Fresh" is a recognized brand name, but "Fresh Lemon" means fresh lemons (not brand "Fresh")
  - Use context: if followed by product type (Fresh Onion, Fresh Fish), brand is likely "Unbranded"
- ALWAYS return a brand value - never leave it null. Use "Unbranded" for commodities.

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

    // With responseMimeType: "application/json", response is guaranteed valid JSON
    const analysis = JSON.parse(text) as ProductAnalysis;
    return this.validateProductAnalysis(analysis, existingContext);
  }

  /**
   * Generate embedding vector for a text string.
   * Uses gemini-embedding-001 model (768-3072 dimensions, default 3072).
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
   * Verify if two products are the same using LLM-as-judge.
   * Returns confidence score and reasoning for match decision.
   */
  async verifyProductMatch(
    analysis: ProductAnalysis,
    candidate: { name: string; brand: string; base_unit: string; base_quantity: number; variety?: string | null; processing?: string | null }
  ): Promise<{ match: boolean; confidence: number; reason: string }> {
    const prompt = `Are these two products the same item? Consider brand, quantity, variety, and processing.

Product A (new analysis):
- Name: ${analysis.suggested_name}
- Brand: ${analysis.brand}
- Quantity: ${analysis.base_quantity} ${analysis.base_unit}
- Variety: ${analysis.variety || "N/A"}
- Processing: ${analysis.processing || "N/A"}

Product B (existing in database):
- Name: ${candidate.name}
- Brand: ${candidate.brand}
- Quantity: ${candidate.base_quantity} ${candidate.base_unit}
- Variety: ${candidate.variety || "N/A"}
- Processing: ${candidate.processing || "N/A"}

RULES:
- Brand MUST match exactly (case-insensitive)
- Quantity and unit MUST match exactly
- Minor name differences are OK if core product is same
- Variety must match if specified (Miniket vs Basmati are different)
- Processing must match if specified (Cut vs Whole are different)

Return JSON: {"match": boolean, "confidence": 0.0-1.0, "reason": "brief explanation"}`;

    try {
      // Use a simpler model config for quick yes/no decisions
      const result = await this.model.generateContent({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.0,  // Deterministic for consistency
          maxOutputTokens: 200,
          responseMimeType: "application/json",
          responseSchema: {
            type: SchemaType.OBJECT,
            properties: {
              match: { type: SchemaType.BOOLEAN },
              confidence: { type: SchemaType.NUMBER },
              reason: { type: SchemaType.STRING }
            },
            required: ["match", "confidence", "reason"]
          }
        }
      });

      const text = result.response.text();
      const verification = JSON.parse(text);
      
      // Ensure confidence is in valid range
      verification.confidence = Math.max(0, Math.min(1, verification.confidence));
      
      return verification;
    } catch (error) {
      console.warn("LLM verification failed:", error);
      // Fallback: no match with low confidence
      return { match: false, confidence: 0, reason: "Verification error" };
    }
  }

  /**
   * DEPRECATED: No longer needed with structured JSON output.
   * Keeping stub for backward compatibility.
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
    if (firstBrace >= 0) {
      if (lastBrace >= 0) {
        cleaned = cleaned.slice(firstBrace, lastBrace + 1);
      } else {
        // Incomplete JSON - extract from first brace to end and try to repair
        cleaned = cleaned.slice(firstBrace);
      }
    }

    // Remove trailing commas
    cleaned = cleaned.replace(/,(\s*[}\]])/g, "$1");

    // Fix unquoted property names
    cleaned = cleaned.replace(/(\{|,)\s*([a-zA-Z_]\w*)\s*:/g, '$1"$2":');

    // Repair incomplete JSON by closing open structures
    cleaned = this.repairIncompleteJSON(cleaned);

    try {
      return JSON.parse(cleaned) as ProductAnalysis;
    } catch {
      // Try extracting from markdown blocks
      const match = text.match(/```(?:json)?\s*(.*?)\s*```/s);
      if (match) {
        let extracted = match[1];
        extracted = extracted.replace(/,(\s*[}\]])/g, "$1");
        extracted = this.repairIncompleteJSON(extracted);
        try {
          return JSON.parse(extracted) as ProductAnalysis;
        } catch {
          // Fall through
        }
      }

      // Last resort: find any JSON-like object
      const objMatch = text.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/s);
      if (objMatch) {
        let lastCleaned = objMatch[0].replace(/,(\s*[}\]])/g, "$1");
        lastCleaned = this.repairIncompleteJSON(lastCleaned);
        try {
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

  /**
   * Validate and sanitize LLM output against constraints.
   * Ensures origin is valid, base_quantity is positive, units are valid.
   */
  private validateProductAnalysis(
    analysis: ProductAnalysis,
    existingContext: {
      brands: string[];
      categories: string[];
      subcategoriesFormatted: string;
    },
  ): ProductAnalysis {
    // Validate origin field
    if (!["local", "foreign"].includes(analysis.origin)) {
      console.warn(`Invalid origin "${analysis.origin}", defaulting to "local"`);
      analysis.origin = "local";
    }

    // Validate base_unit
    const validUnits = ["kg", "L", "pcs", "dozen", "unit"];
    if (!validUnits.includes(analysis.base_unit)) {
      console.warn(`Invalid base_unit "${analysis.base_unit}", defaulting to "unit"`);
      analysis.base_unit = "unit";
    }

    // Validate base_quantity is positive number
    const qty = Number(analysis.base_quantity);
    if (isNaN(qty) || qty <= 0) {
      console.warn(`Invalid base_quantity "${analysis.base_quantity}", defaulting to 1.0`);
      analysis.base_quantity = 1.0;
    } else {
      analysis.base_quantity = qty;
    }

    // Validate suggested_name is not empty
    if (!analysis.suggested_name || analysis.suggested_name.trim().length === 0) {
      console.warn("Empty suggested_name, using fallback");
      analysis.suggested_name = `Product ${analysis.base_quantity}${analysis.base_unit}`;
    }

    // Trim string fields
    analysis.brand = analysis.brand?.trim() || "Unbranded";
    analysis.category = analysis.category?.trim() || "General";
    analysis.subcategory = analysis.subcategory?.trim() || "Other";
    analysis.suggested_name = analysis.suggested_name.trim().slice(0, 255);
    analysis.variety = analysis.variety?.trim() || null;
    analysis.processing = analysis.processing?.trim() || null;

    return analysis;
  }

  /**
   * Repair incomplete JSON by closing unclosed braces/brackets.
   * Handles cases where LLM response is truncated mid-generation.
   */
  private repairIncompleteJSON(json: string): string {
    let cleaned = json.trim();

    // Count open/close braces
    const openBraces = (cleaned.match(/\{/g) || []).length;
    const closeBraces = (cleaned.match(/\}/g) || []).length;
    const openBrackets = (cleaned.match(/\[/g) || []).length;
    const closeBrackets = (cleaned.match(/\]/g) || []).length;

    // Close unclosed braces
    for (let i = 0; i < openBraces - closeBraces; i++) {
      cleaned += "}";
    }

    // Close unclosed brackets
    for (let i = 0; i < openBrackets - closeBrackets; i++) {
      cleaned += "]";
    }

    return cleaned;
  }
}