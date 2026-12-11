-- Preserve catalog and order records while removing obsolete supplier identifiers.
ALTER TABLE product_variants DROP COLUMN IF EXISTS cj_variant_id;
ALTER TABLE products DROP COLUMN IF EXISTS cj_product_id;
