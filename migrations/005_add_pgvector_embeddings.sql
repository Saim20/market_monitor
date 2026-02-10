-- Migration: Add pgvector extension, product_embeddings table, and structured error JSONB
-- Run this in Supabase SQL Editor

-- =====================
-- ENABLE pgvector EXTENSION
-- =====================
CREATE EXTENSION IF NOT EXISTS vector;

-- =====================
-- EMBEDDING TYPE ENUM
-- =====================
DO $$ BEGIN
  CREATE TYPE embedding_type AS ENUM ('master_product', 'scraped_item');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- =====================
-- PRODUCT EMBEDDINGS TABLE
-- =====================
-- Stores vector embeddings for semantic search (RAG).
-- Uses Google Gemini text-embedding-004 (768 dimensions).
CREATE TABLE IF NOT EXISTS product_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    master_product_id UUID REFERENCES master_products(id) ON DELETE CASCADE,
    scraped_item_id UUID REFERENCES scraped_items(id) ON DELETE CASCADE,
    embedding_type embedding_type NOT NULL,
    embedding vector(768) NOT NULL,
    content_text TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- Exactly one of master_product_id or scraped_item_id must be set
    CONSTRAINT one_entity_required CHECK (
        (master_product_id IS NOT NULL AND scraped_item_id IS NULL) OR
        (master_product_id IS NULL AND scraped_item_id IS NOT NULL)
    ),

    -- Unique embedding per entity
    CONSTRAINT unique_master_embedding UNIQUE (master_product_id, embedding_type),
    CONSTRAINT unique_scraped_embedding UNIQUE (scraped_item_id, embedding_type)
);

-- Indexes for cosine similarity search
CREATE INDEX IF NOT EXISTS idx_product_embeddings_master
    ON product_embeddings (master_product_id)
    WHERE master_product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_product_embeddings_scraped
    ON product_embeddings (scraped_item_id)
    WHERE scraped_item_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_product_embeddings_type
    ON product_embeddings (embedding_type);

-- HNSW index for fast cosine similarity search
CREATE INDEX IF NOT EXISTS idx_product_embeddings_vector
    ON product_embeddings
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- =====================
-- VECTOR SIMILARITY SEARCH FUNCTION
-- =====================
-- Used by the AI agent to find matching products via RAG
CREATE OR REPLACE FUNCTION match_product_embeddings(
    query_embedding vector(768),
    match_type embedding_type,
    match_threshold float DEFAULT 0.7,
    match_count int DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    master_product_id UUID,
    scraped_item_id UUID,
    content_text TEXT,
    similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        pe.id,
        pe.master_product_id,
        pe.scraped_item_id,
        pe.content_text,
        1 - (pe.embedding <=> query_embedding) AS similarity
    FROM product_embeddings pe
    WHERE pe.embedding_type = match_type
      AND 1 - (pe.embedding <=> query_embedding) > match_threshold
    ORDER BY pe.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- =====================
-- ADD STRUCTURED ERROR JSONB TO SCRAPE_LOGS
-- =====================
-- Adds a JSONB column for structured error payloads with stack traces
DO $$ BEGIN
  ALTER TABLE scrape_logs ADD COLUMN error_details JSONB;
EXCEPTION
  WHEN duplicate_column THEN NULL;
END $$;

-- Add a comment for documentation
COMMENT ON COLUMN scrape_logs.error_details IS
    'Structured JSON error payload: {type, message, stack, url, scrapedItemId, sourceId, timestamp, context}';

COMMENT ON TABLE product_embeddings IS
    'Vector embeddings for semantic product matching (RAG). Uses Gemini text-embedding-004 (768d).';
