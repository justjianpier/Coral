ALTER TABLE product_variants
  ADD COLUMN price NUMERIC(12, 2) CHECK (price IS NULL OR price > 0);
