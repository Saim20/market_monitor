/**
 * Supabase client factory for server-side operations.
 * Ported from Python market_monitor/db/client.py
 */

import { createClient, SupabaseClient as SupabaseClientType } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import type {
  Source,
  Brand,
  Category,
  Subcategory,
  MasterProduct,
  ScrapedItem,
  PriceHistory,
  PriceHistoryInsert,
  ScrapedItemInsert,
  ScrapedItemWithRelations,
  ScrapeErrorDetails,
} from "../types";

export class SupabaseDB {
  public client: SupabaseClientType<Database>;

  constructor(url?: string, key?: string) {
    const supabaseUrl = url ?? process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = key ?? process.env.SUPABASE_SECRET_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        "Missing Supabase credentials. Set SUPABASE_URL and SUPABASE_SECRET_KEY environment variables.",
      );
    }

    this.client = createClient<Database>(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  // =====================
  // SOURCE OPERATIONS
  // =====================

  async getSourceBySpiderName(spiderName: string): Promise<Source | null> {
    const { data } = await this.client
      .from("sources")
      .select("*")
      .eq("spider_name", spiderName)
      .single();
    return data;
  }

  async getAllSources(): Promise<Source[]> {
    const { data } = await this.client.from("sources").select("*");
    return data ?? [];
  }

  // =====================
  // SCRAPED ITEMS OPERATIONS
  // =====================

  async getScrapedItemsBySource(
    sourceId: string,
    activeOnly = true,
  ): Promise<ScrapedItemWithRelations[]> {
    let query = this.client.from("scraped_items").select(`
      id,
      url,
      external_id,
      raw_name,
      barcode,
      quantity_amount,
      quantity_unit,
      conversion_factor,
      content_hash,
      is_active,
      source_id,
      master_product:master_products(
        id,
        name,
        variety,
        processing,
        origin,
        base_unit,
        base_quantity,
        brand:brands(id, name),
        subcategory:subcategories(
          id,
          name,
          category:categories(id, name)
        )
      )
    `).eq("source_id", sourceId);

    if (activeOnly) {
      query = query.eq("is_active", true);
    }

    const { data, error } = await query;
    if (error) throw error;
    // Cast through unknown because Supabase returns the join as an array but we know it's a single relation
    return (data ?? []) as unknown as ScrapedItemWithRelations[];
  }

  async getScrapedItemsBySpiderName(
    spiderName: string,
    activeOnly = true,
  ): Promise<ScrapedItemWithRelations[]> {
    const source = await this.getSourceBySpiderName(spiderName);
    if (!source) return [];
    return this.getScrapedItemsBySource(source.id, activeOnly);
  }

  async createScrapedItem(item: ScrapedItemInsert): Promise<ScrapedItem | null> {
    // Remove undefined values
    const cleaned = Object.fromEntries(
      Object.entries(item).filter(([, v]) => v !== undefined),
    );
    const { data, error } = await this.client
      .from("scraped_items")
      .insert(cleaned as ScrapedItemInsert)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async linkScrapedItemToMaster(
    scrapedItemId: string,
    masterProductId: string,
    conversionFactor: number,
  ): Promise<ScrapedItem | null> {
    const { data, error } = await this.client
      .from("scraped_items")
      .update({
        master_product_id: masterProductId,
        conversion_factor: conversionFactor,
        updated_at: new Date().toISOString(),
      })
      .eq("id", scrapedItemId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateScrapedItemContentHash(
    scrapedItemId: string,
    contentHash: string,
  ): Promise<void> {
    const { error } = await this.client
      .from("scraped_items")
      .update({
        content_hash: contentHash,
        updated_at: new Date().toISOString(),
      })
      .eq("id", scrapedItemId);
    if (error) throw error;
  }

  // =====================
  // PRICE HISTORY OPERATIONS
  // =====================

  async insertPriceHistory(entry: PriceHistoryInsert): Promise<PriceHistory | null> {
    const { data, error } = await this.client
      .from("price_history")
      .insert(entry)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async insertPriceHistoryBatch(entries: PriceHistoryInsert[]): Promise<PriceHistory[]> {
    if (entries.length === 0) return [];
    const { data, error } = await this.client
      .from("price_history")
      .insert(entries)
      .select();
    if (error) throw error;
    return data ?? [];
  }

  async getLatestPriceForScrapedItem(scrapedItemId: string): Promise<PriceHistory | null> {
    const { data } = await this.client
      .from("price_history")
      .select("*")
      .eq("scraped_item_id", scrapedItemId)
      .order("scraped_at", { ascending: false })
      .limit(1)
      .single();
    return data;
  }

  async getPriceHistoryForScrapedItem(
    scrapedItemId: string,
    days = 30,
  ): Promise<PriceHistory[]> {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString();
    const { data } = await this.client
      .from("price_history")
      .select("*")
      .eq("scraped_item_id", scrapedItemId)
      .gte("scraped_at", cutoff)
      .order("scraped_at", { ascending: false });
    return data ?? [];
  }

  // =====================
  // MASTER PRODUCT OPERATIONS
  // =====================

  async getOrCreateMasterProduct(params: {
    name: string;
    brandId: string;
    subcategoryId: string;
    baseUnit: Database["public"]["Enums"]["base_unit_type"];
    baseQuantity: number;
    variety?: string | null;
    processing?: string | null;
    origin?: string;
  }): Promise<MasterProduct> {
    // Search for existing
    let query = this.client
      .from("master_products")
      .select("*")
      .eq("brand_id", params.brandId)
      .eq("subcategory_id", params.subcategoryId)
      .eq("origin", params.origin ?? "local")
      .eq("base_unit", params.baseUnit)
      .eq("base_quantity", params.baseQuantity);

    if (params.variety != null) {
      query = query.eq("variety", params.variety);
    } else {
      query = query.is("variety", null);
    }

    if (params.processing != null) {
      query = query.eq("processing", params.processing);
    } else {
      query = query.is("processing", null);
    }

    const { data: existing } = await query;
    if (existing && existing.length > 0) {
      return existing[0];
    }

    // Create new
    const insertData: Record<string, unknown> = {
      name: params.name,
      brand_id: params.brandId,
      subcategory_id: params.subcategoryId,
      base_unit: params.baseUnit,
      base_quantity: params.baseQuantity,
      origin: params.origin ?? "local",
    };
    if (params.variety != null) insertData.variety = params.variety;
    if (params.processing != null) insertData.processing = params.processing;

    const { data, error } = await this.client
      .from("master_products")
      .insert(insertData as any)
      .select()
      .single();
    if (error) throw error;
    return data!;
  }

  async getMasterProductById(id: string): Promise<MasterProduct | null> {
    const { data } = await this.client
      .from("master_products")
      .select("*")
      .eq("id", id)
      .single();
    return data;
  }

  async getAllMasterProductsWithRelations() {
    const { data, error } = await this.client
      .from("master_products")
      .select("*, brands(*), subcategories(*, categories(*))");
    if (error) throw error;
    return data ?? [];
  }

  // =====================
  // BRAND / CATEGORY OPERATIONS
  // =====================

  async getOrCreateBrand(brandName: string): Promise<Brand> {
    const { data: existing } = await this.client
      .from("brands")
      .select("*")
      .eq("name", brandName);
    if (existing && existing.length > 0) return existing[0];

    const { data, error } = await this.client
      .from("brands")
      .insert({ name: brandName })
      .select()
      .single();
    if (error) throw error;
    return data!;
  }

  async getAllBrands(): Promise<Brand[]> {
    const { data } = await this.client.from("brands").select("*");
    return data ?? [];
  }

  async getOrCreateCategory(categoryName: string): Promise<Category> {
    const { data: existing } = await this.client
      .from("categories")
      .select("*")
      .eq("name", categoryName);
    if (existing && existing.length > 0) return existing[0];

    const { data, error } = await this.client
      .from("categories")
      .insert({ name: categoryName })
      .select()
      .single();
    if (error) throw error;
    return data!;
  }

  async getAllCategories(): Promise<Category[]> {
    const { data } = await this.client.from("categories").select("*");
    return data ?? [];
  }

  async getOrCreateSubcategory(
    subcategoryName: string,
    categoryId: string,
  ): Promise<Subcategory> {
    const { data: existing } = await this.client
      .from("subcategories")
      .select("*")
      .eq("name", subcategoryName)
      .eq("category_id", categoryId);
    if (existing && existing.length > 0) return existing[0];

    const { data, error } = await this.client
      .from("subcategories")
      .insert({ name: subcategoryName, category_id: categoryId })
      .select()
      .single();
    if (error) throw error;
    return data!;
  }

  async getSubcategoriesWithCategories() {
    const { data } = await this.client
      .from("subcategories")
      .select("name, categories(name)");
    return data ?? [];
  }

  // =====================
  // LOGGING OPERATIONS
  // =====================

  async logScrape(params: {
    status: string;
    message?: string;
    sourceId?: string;
    itemId?: string;
    url?: string;
    errorDetails?: ScrapeErrorDetails;
  }): Promise<void> {
    const logEntry: Record<string, unknown> = {
      status: params.status,
    };
    if (params.message) logEntry.message = params.message;
    if (params.sourceId) logEntry.source_id = params.sourceId;
    if (params.itemId) logEntry.item_id = params.itemId;
    if (params.url) logEntry.url = params.url;
    if (params.errorDetails) logEntry.error_details = params.errorDetails;

    try {
      await this.client.from("scrape_logs").insert(logEntry as any);
    } catch (err) {
      console.error("[SupabaseDB] Failed to write log:", err);
    }
  }

  async logError(
    error: Error | string,
    sourceId?: string,
    itemId?: string,
    url?: string,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : error;
    const stack = error instanceof Error ? error.stack : undefined;

    console.error(`[Scrape Error] ${message} (url: ${url})`);

    const errorDetails: ScrapeErrorDetails = {
      type: error instanceof Error ? error.constructor.name : "Error",
      message,
      stack,
      url,
      scrapedItemId: itemId,
      sourceId,
      timestamp: new Date().toISOString(),
    };

    await this.logScrape({
      status: "error",
      message,
      sourceId,
      itemId,
      url,
      errorDetails,
    });
  }

  async logSuccess(sourceId?: string, itemId?: string, url?: string): Promise<void> {
    await this.logScrape({ status: "success", sourceId, itemId, url });
  }
}
