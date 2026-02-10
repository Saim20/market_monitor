export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      brands: {
        Row: {
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      master_products: {
        Row: {
          barcode: string | null
          base_quantity: number | null
          base_unit: Database["public"]["Enums"]["base_unit_type"]
          brand_id: string
          created_at: string | null
          id: string
          name: string
          origin: string
          processing: string | null
          subcategory_id: string
          updated_at: string | null
          variant_label: string | null
          variety: string | null
        }
        Insert: {
          barcode?: string | null
          base_quantity?: number | null
          base_unit: Database["public"]["Enums"]["base_unit_type"]
          brand_id: string
          created_at?: string | null
          id?: string
          name: string
          origin?: string
          processing?: string | null
          subcategory_id: string
          updated_at?: string | null
          variant_label?: string | null
          variety?: string | null
        }
        Update: {
          barcode?: string | null
          base_quantity?: number | null
          base_unit?: Database["public"]["Enums"]["base_unit_type"]
          brand_id?: string
          created_at?: string | null
          id?: string
          name?: string
          origin?: string
          processing?: string | null
          subcategory_id?: string
          updated_at?: string | null
          variant_label?: string | null
          variety?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "master_products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "master_products_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "subcategories"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          created_at: string | null
          id: string
          mrp: number
          normalized_price: number | null
          price: number
          scraped_at: string
          scraped_item_id: string
          stock_status: Database["public"]["Enums"]["stock_status_type"]
        }
        Insert: {
          created_at?: string | null
          id?: string
          mrp: number
          normalized_price?: number | null
          price: number
          scraped_at: string
          scraped_item_id: string
          stock_status?: Database["public"]["Enums"]["stock_status_type"]
        }
        Update: {
          created_at?: string | null
          id?: string
          mrp?: number
          normalized_price?: number | null
          price?: number
          scraped_at?: string
          scraped_item_id?: string
          stock_status?: Database["public"]["Enums"]["stock_status_type"]
        }
        Relationships: [
          {
            foreignKeyName: "price_history_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "master_product_prices"
            referencedColumns: ["scraped_item_id"]
          },
          {
            foreignKeyName: "price_history_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items_full"
            referencedColumns: ["id"]
          },
        ]
      }
      product_embeddings: {
        Row: {
          content_hash: string
          content_text: string
          created_at: string | null
          embedding: string
          embedding_type: Database["public"]["Enums"]["embedding_type"]
          id: string
          master_product_id: string | null
          scraped_item_id: string | null
          updated_at: string | null
        }
        Insert: {
          content_hash: string
          content_text: string
          created_at?: string | null
          embedding: string
          embedding_type: Database["public"]["Enums"]["embedding_type"]
          id?: string
          master_product_id?: string | null
          scraped_item_id?: string | null
          updated_at?: string | null
        }
        Update: {
          content_hash?: string
          content_text?: string
          created_at?: string | null
          embedding?: string
          embedding_type?: Database["public"]["Enums"]["embedding_type"]
          id?: string
          master_product_id?: string | null
          scraped_item_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_embeddings_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "master_product_prices"
            referencedColumns: ["master_product_id"]
          },
          {
            foreignKeyName: "product_embeddings_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "master_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_embeddings_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "scraped_items_full"
            referencedColumns: ["master_product_id"]
          },
          {
            foreignKeyName: "product_embeddings_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "master_product_prices"
            referencedColumns: ["scraped_item_id"]
          },
          {
            foreignKeyName: "product_embeddings_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_embeddings_scraped_item_id_fkey"
            columns: ["scraped_item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items_full"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_logs: {
        Row: {
          created_at: string | null
          error_details: Json | null
          id: string
          item_id: string | null
          message: string | null
          source_id: string | null
          status: string
          url: string | null
        }
        Insert: {
          created_at?: string | null
          error_details?: Json | null
          id?: string
          item_id?: string | null
          message?: string | null
          source_id?: string | null
          status: string
          url?: string | null
        }
        Update: {
          created_at?: string | null
          error_details?: Json | null
          id?: string
          item_id?: string | null
          message?: string | null
          source_id?: string | null
          status?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scrape_logs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "master_product_prices"
            referencedColumns: ["scraped_item_id"]
          },
          {
            foreignKeyName: "scrape_logs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_logs_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "scraped_items_full"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_logs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      scraped_items: {
        Row: {
          barcode: string | null
          content_hash: string | null
          conversion_factor: number | null
          created_at: string | null
          external_id: string | null
          id: string
          is_active: boolean | null
          latest_mrp: number | null
          latest_price: number | null
          latest_scraped_at: string | null
          master_product_id: string | null
          quantity_amount: number | null
          quantity_unit: string | null
          raw_name: string | null
          source_id: string
          updated_at: string | null
          url: string
        }
        Insert: {
          barcode?: string | null
          content_hash?: string | null
          conversion_factor?: number | null
          created_at?: string | null
          external_id?: string | null
          id?: string
          is_active?: boolean | null
          latest_mrp?: number | null
          latest_price?: number | null
          latest_scraped_at?: string | null
          master_product_id?: string | null
          quantity_amount?: number | null
          quantity_unit?: string | null
          raw_name?: string | null
          source_id: string
          updated_at?: string | null
          url: string
        }
        Update: {
          barcode?: string | null
          content_hash?: string | null
          conversion_factor?: number | null
          created_at?: string | null
          external_id?: string | null
          id?: string
          is_active?: boolean | null
          latest_mrp?: number | null
          latest_price?: number | null
          latest_scraped_at?: string | null
          master_product_id?: string | null
          quantity_amount?: number | null
          quantity_unit?: string | null
          raw_name?: string | null
          source_id?: string
          updated_at?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "scraped_items_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "master_product_prices"
            referencedColumns: ["master_product_id"]
          },
          {
            foreignKeyName: "scraped_items_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "master_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scraped_items_master_product_id_fkey"
            columns: ["master_product_id"]
            isOneToOne: false
            referencedRelation: "scraped_items_full"
            referencedColumns: ["master_product_id"]
          },
          {
            foreignKeyName: "scraped_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          base_url: string
          created_at: string | null
          id: string
          name: string
          spider_name: string
        }
        Insert: {
          base_url: string
          created_at?: string | null
          id?: string
          name: string
          spider_name: string
        }
        Update: {
          base_url?: string
          created_at?: string | null
          id?: string
          name?: string
          spider_name?: string
        }
        Relationships: []
      }
      subcategories: {
        Row: {
          category_id: string
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          category_id: string
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          category_id?: string
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "subcategories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      master_product_prices: {
        Row: {
          barcode: string | null
          base_quantity: number | null
          base_unit: Database["public"]["Enums"]["base_unit_type"] | null
          brand_name: string | null
          category_name: string | null
          is_on_sale: boolean | null
          master_product_id: string | null
          mrp: number | null
          price: number | null
          product_name: string | null
          scraped_at: string | null
          scraped_item_id: string | null
          source_name: string | null
          subcategory_name: string | null
          variant_label: string | null
        }
        Relationships: []
      }
      scraped_items_full: {
        Row: {
          barcode: string | null
          brand_name: string | null
          category_name: string | null
          content_hash: string | null
          conversion_factor: number | null
          created_at: string | null
          external_id: string | null
          id: string | null
          is_active: boolean | null
          latest_mrp: number | null
          latest_price: number | null
          latest_scraped_at: string | null
          master_barcode: string | null
          master_base_quantity: number | null
          master_base_unit: Database["public"]["Enums"]["base_unit_type"] | null
          master_product_id: string | null
          master_product_name: string | null
          origin: string | null
          processing: string | null
          quantity_amount: number | null
          quantity_unit: string | null
          raw_name: string | null
          source_name: string | null
          spider_name: string | null
          subcategory_name: string | null
          updated_at: string | null
          url: string | null
          variant_label: string | null
          variety: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      match_product_embeddings: {
        Args: {
          match_count?: number
          match_threshold?: number
          match_type: Database["public"]["Enums"]["embedding_type"]
          query_embedding: string
        }
        Returns: {
          content_text: string
          id: string
          master_product_id: string
          scraped_item_id: string
          similarity: number
        }[]
      }
    }
    Enums: {
      base_unit_type: "kg" | "L" | "pcs" | "dozen" | "unit"
      embedding_type: "master_product" | "scraped_item"
      stock_status_type: "in_stock" | "out_of_stock" | "limited" | "unknown"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      base_unit_type: ["kg", "L", "pcs", "dozen", "unit"],
      embedding_type: ["master_product", "scraped_item"],
      stock_status_type: ["in_stock", "out_of_stock", "limited", "unknown"],
    },
  },
} as const
