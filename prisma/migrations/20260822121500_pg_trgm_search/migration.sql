-- Trigram search over food.search_text.
-- Prisma cannot express an operator class, so this index is hand-written.
-- Without gin_trgm_ops a LIKE '%chicken%' over 10k+ rows is a sequential scan.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "food_search_text_trgm_idx"
  ON "food" USING GIN ("searchText" gin_trgm_ops);
