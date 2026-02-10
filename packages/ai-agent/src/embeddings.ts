/**
 * RAG (Retrieval-Augmented Generation) service using Supabase pgvector.
 * Stores and searches embeddings for master products and scraped items
 * to enable semantic matching beyond fuzzy string comparison.
 *
 * NOTE: The product_embeddings table and match_product_embeddings RPC
 * are created by migration 005. Until the types are regenerated after
 * running that migration, we use `(client as any)` for those queries.
 * After running `pnpm gen:types`, these will become fully typed.
 */

import { SupabaseDB } from "@market-monitor/shared";
import { GeminiClient } from "./gemini.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedClient = any;

export interface EmbeddingRecord {
  id: string;
  master_product_id: string | null;
  scraped_item_id: string | null;
  embedding_type: "master_product" | "scraped_item";
  content_text: string;
  content_hash: string;
  similarity?: number;
}

export class EmbeddingService {
  private db: SupabaseDB;
  private gemini: GeminiClient;

  /** Untyped client handle for product_embeddings (not in generated types until migration 005 + type regen) */
  private get uc(): UntypedClient {
    return this.db.client;
  }

  constructor(db: SupabaseDB, gemini: GeminiClient) {
    this.db = db;
    this.gemini = gemini;
  }

  /**
   * Generate and store embedding for a master product.
   * Content text combines name, brand, category, variety for rich semantics.
   */
  async embedMasterProduct(masterProductId: string): Promise<void> {
    const product = await this.db.getMasterProductById(masterProductId);
    if (!product) return;

    // Fetch brand and subcategory for richer content
    const fullProduct = await this.db.client
      .from("master_products")
      .select("*, brands(name), subcategories(name, categories(name))")
      .eq("id", masterProductId)
      .single();

    const mp = fullProduct.data as any;
    const brandName = mp?.brands?.name ?? "";
    const subcatName = mp?.subcategories?.name ?? "";
    const catName = mp?.subcategories?.categories?.name ?? "";

    const contentText = [
      product.name,
      brandName,
      catName,
      subcatName,
      product.variety,
      product.processing,
      product.origin,
      `${product.base_quantity} ${product.base_unit}`,
    ]
      .filter(Boolean)
      .join(" ");

    const contentHash = simpleHash(contentText);

    // Check if embedding exists and is current
    const existing = await this.uc
      .from("product_embeddings")
      .select("id, content_hash")
      .eq("master_product_id", masterProductId)
      .eq("embedding_type", "master_product")
      .maybeSingle();

    if (existing.data?.content_hash === contentHash) {
      return; // Already up to date
    }

    const embedding = await this.gemini.generateEmbedding(contentText);

    if (existing.data) {
      // Update existing
      await this.uc
        .from("product_embeddings")
        .update({
          embedding: JSON.stringify(embedding),
          content_text: contentText,
          content_hash: contentHash,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.data.id);
    } else {
      // Insert new
      await this.uc.from("product_embeddings").insert({
        master_product_id: masterProductId,
        scraped_item_id: null,
        embedding_type: "master_product",
        embedding: JSON.stringify(embedding),
        content_text: contentText,
        content_hash: contentHash,
      });
    }
  }

  /**
   * Generate and store embedding for a scraped item.
   * Content text uses raw_name for semantic matching.
   */
  async embedScrapedItem(scrapedItemId: string): Promise<void> {
    const { data: item } = await this.db.client
      .from("scraped_items")
      .select("id, raw_name, quantity_amount, quantity_unit")
      .eq("id", scrapedItemId)
      .single();

    if (!item?.raw_name) return;

    const contentText = [
      item.raw_name,
      item.quantity_amount ? `${item.quantity_amount}` : null,
      item.quantity_unit,
    ]
      .filter(Boolean)
      .join(" ");

    const contentHash = simpleHash(contentText);

    // Check if embedding exists and is current
    const existing = await this.uc
      .from("product_embeddings")
      .select("id, content_hash")
      .eq("scraped_item_id", scrapedItemId)
      .eq("embedding_type", "scraped_item")
      .maybeSingle();

    if (existing.data?.content_hash === contentHash) {
      return; // Already up to date
    }

    const embedding = await this.gemini.generateEmbedding(contentText);

    if (existing.data) {
      await this.uc
        .from("product_embeddings")
        .update({
          embedding: JSON.stringify(embedding),
          content_text: contentText,
          content_hash: contentHash,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.data.id);
    } else {
      await this.uc.from("product_embeddings").insert({
        master_product_id: null,
        scraped_item_id: scrapedItemId,
        embedding_type: "scraped_item",
        embedding: JSON.stringify(embedding),
        content_text: contentText,
        content_hash: contentHash,
      });
    }
  }

  /**
   * Search for similar master products using cosine similarity.
   * Calls the match_product_embeddings database function.
   *
   * @returns Top matching master product IDs with similarity scores
   */
  async findSimilarMasterProducts(
    queryText: string,
    limit = 5,
    threshold = 0.7,
  ): Promise<Array<{ masterProductId: string; similarity: number; contentText: string }>> {
    const queryEmbedding = await this.gemini.generateEmbedding(queryText);

    const { data, error } = await this.uc.rpc("match_product_embeddings", {
      query_embedding: JSON.stringify(queryEmbedding),
      match_type: "master_product",
      match_threshold: threshold,
      match_count: limit,
    });

    if (error) {
      console.error("Error searching embeddings:", error);
      return [];
    }

    return (data ?? []).map((row: any) => ({
      masterProductId: row.master_product_id,
      similarity: row.similarity,
      contentText: row.content_text,
    }));
  }

  /**
   * Search for similar scraped items using cosine similarity.
   */
  async findSimilarScrapedItems(
    queryText: string,
    limit = 5,
    threshold = 0.7,
  ): Promise<Array<{ scrapedItemId: string; similarity: number; contentText: string }>> {
    const queryEmbedding = await this.gemini.generateEmbedding(queryText);

    const { data, error } = await this.uc.rpc("match_product_embeddings", {
      query_embedding: JSON.stringify(queryEmbedding),
      match_type: "scraped_item",
      match_threshold: threshold,
      match_count: limit,
    });

    if (error) {
      console.error("Error searching embeddings:", error);
      return [];
    }

    return (data ?? []).map((row: any) => ({
      scrapedItemId: row.scraped_item_id,
      similarity: row.similarity,
      contentText: row.content_text,
    }));
  }
}

/** Simple hash for content comparison (not cryptographic) */
function simpleHash(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return hash.toString(36);
}
