import { Router } from "express";
import { requireRole, requireUser } from "./auth.js";
import { pool } from "./db/pool.js";
import { HttpError, positiveId, validatePrice, validateProduct } from "./validation.js";

const productColumns = `
  SELECT p.id, p.name, p.description, p.base_price AS "basePrice",
         p.image_url AS "imageUrl", p.is_active AS "isActive",
         p.category_id AS "categoryId", c.name AS "categoryName",
         p.brand_id AS "brandId", b.name AS "brandName",
         COALESCE(stock.total, 0) AS "totalStock",
         COALESCE(stock.min_price, p.base_price) AS "minPrice",
         COALESCE(stock.max_price, p.base_price) AS "maxPrice"
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN LATERAL (
    SELECT SUM(v.stock) AS total,
           MIN(COALESCE(v.price, p.base_price)) AS min_price,
           MAX(COALESCE(v.price, p.base_price)) AS max_price
    FROM product_variants v WHERE v.product_id = p.id
  ) stock ON TRUE
`;

function mapProduct(row) {
  return {
    ...row,
    basePrice: Number(row.basePrice),
    totalStock: Number(row.totalStock),
    minPrice: Number(row.minPrice),
    maxPrice: Number(row.maxPrice),
  };
}

async function findProduct(id, includeInactive = false) {
  const result = await pool.query(
    `${productColumns} WHERE p.id = $1 ${includeInactive ? "" : "AND p.is_active = TRUE"}`,
    [id],
  );
  if (!result.rowCount) throw new HttpError(404, "Product not found.");
  const variants = await pool.query(
    `SELECT v.id, v.sku, v.stock, v.price, v.size_id AS "sizeId", s.name AS size,
            v.color_id AS "colorId", c.name AS color
     FROM product_variants v
     JOIN sizes s ON s.id = v.size_id
     JOIN colors c ON c.id = v.color_id
     WHERE v.product_id = $1 ORDER BY s.id, c.id`,
    [id],
  );
  const product = mapProduct(result.rows[0]);
  return {
    ...product,
    variants: variants.rows.map((variant) => ({
      ...variant,
      price: variant.price == null ? null : Number(variant.price),
      effectivePrice: variant.price == null ? product.basePrice : Number(variant.price),
    })),
  };
}

export const publicProducts = Router();

publicProducts.get("/filters", async (_req, res) => {
  const [sizes, colors] = await Promise.all([
    pool.query(`SELECT DISTINCT s.name FROM sizes s
      JOIN product_variants v ON v.size_id = s.id
      JOIN products p ON p.id = v.product_id
      WHERE p.is_active = TRUE ORDER BY s.name`),
    pool.query(`SELECT DISTINCT c.name FROM colors c
      JOIN product_variants v ON v.color_id = c.id
      JOIN products p ON p.id = v.product_id
      WHERE p.is_active = TRUE ORDER BY c.name`),
  ]);
  res.json({ sizes: sizes.rows.map((row) => row.name), colors: colors.rows.map((row) => row.name) });
});

publicProducts.get("/", async (req, res) => {
  const { size, color, categoryId, inStock, search } = req.query;
  if (
    [size, color, categoryId, inStock, search].some(
      (value) => value !== undefined && typeof value !== "string",
    )
  ) {
    throw new HttpError(400, "Invalid filters.");
  }
  if (inStock !== undefined && !["true", "false"].includes(inStock)) {
    throw new HttpError(400, "inStock must be true or false.");
  }
  const params = [];
  const filters = ["p.is_active = TRUE"];
  if (search !== undefined) {
    if (!search.trim() || search.length > 120) throw new HttpError(400, "Search must contain 1–120 characters.");
    params.push(`%${search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    filters.push(`(p.name ILIKE $${params.length} ESCAPE '\\' OR p.description ILIKE $${params.length} ESCAPE '\\')`);
  }
  if (categoryId !== undefined) {
    params.push(positiveId(categoryId));
    filters.push(`p.category_id = $${params.length}`);
  }
  if (inStock === "true") filters.push("COALESCE(stock.total, 0) > 0");
  if (inStock === "false") filters.push("COALESCE(stock.total, 0) = 0");
  if (size !== undefined || color !== undefined) {
    const variantFilters = ["v.product_id = p.id"];
    if (inStock === "true") variantFilters.push("v.stock > 0");
    if (size !== undefined) {
      params.push(size);
      variantFilters.push(`LOWER(s.name) = LOWER($${params.length})`);
    }
    if (color !== undefined) {
      params.push(color);
      variantFilters.push(`LOWER(co.name) = LOWER($${params.length})`);
    }
    filters.push(`EXISTS (SELECT 1 FROM product_variants v
      JOIN sizes s ON s.id = v.size_id JOIN colors co ON co.id = v.color_id
      WHERE ${variantFilters.join(" AND ")})`);
  }
  const result = await pool.query(
    `${productColumns} WHERE ${filters.join(" AND ")} ORDER BY p.id DESC`,
    params,
  );
  res.json(result.rows.map(mapProduct));
});

publicProducts.get("/:id", async (req, res) => {
  res.json(await findProduct(positiveId(req.params.id)));
});

export const adminProducts = Router();
export const productVisibility = Router();

productVisibility.patch("/:id/visibility", requireUser, requireRole("ROLE_ADMIN"), async (req, res) => {
  const id = positiveId(req.params.id);
  const isActive = req.body?.isActive;
  if (typeof isActive !== "boolean") {
    throw new HttpError(400, "isActive must be a boolean.");
  }
  const result = await pool.query(
    `UPDATE products SET is_active = $1, updated_at = NOW()
     WHERE id = $2 RETURNING id, is_active AS "isActive"`,
    [isActive, id],
  );
  if (!result.rowCount) throw new HttpError(404, "Product not found.");
  res.json(result.rows[0]);
});

adminProducts.get("/catalog-options", async (_req, res) => {
  const [sizes, colors, brands] = await Promise.all([
    pool.query("SELECT id, name FROM sizes ORDER BY id"),
    pool.query("SELECT id, name FROM colors ORDER BY id"),
    pool.query("SELECT id, name FROM brands ORDER BY id"),
  ]);
  res.json({ sizes: sizes.rows, colors: colors.rows, brands: brands.rows });
});

adminProducts.get("/products", async (_req, res) => {
  const result = await pool.query(`${productColumns} ORDER BY p.id DESC`);
  res.json(result.rows.map(mapProduct));
});

adminProducts.get("/products/:id", async (req, res) => {
  res.json(await findProduct(positiveId(req.params.id), true));
});

adminProducts.post("/products", async (req, res) => {
  const product = validateProduct(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO products (name, description, base_price, category_id, brand_id, image_url, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        product.name,
        product.description,
        product.basePrice,
        product.categoryId,
        product.brandId,
        product.imageUrl,
        product.isActive,
      ],
    );
    const id = result.rows[0].id;
    for (const variant of product.variants) {
      await client.query(
        `INSERT INTO product_variants (product_id, size_id, color_id, sku, stock, price)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, variant.sizeId, variant.colorId, variant.sku, variant.stock, variant.price ?? null],
      );
    }
    await client.query("COMMIT");
    res.status(201).json(await findProduct(id, true));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

adminProducts.put("/products/:id", async (req, res) => {
  const id = positiveId(req.params.id);
  const product = validateProduct(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      `UPDATE products SET name = $1, description = $2, base_price = $3,
       category_id = $4, brand_id = $5, image_url = $6, is_active = $7, updated_at = NOW()
       WHERE id = $8 RETURNING id`,
      [
        product.name,
        product.description,
        product.basePrice,
        product.categoryId,
        product.brandId,
        product.imageUrl,
        product.isActive,
        id,
      ],
    );
    if (!updated.rowCount) throw new HttpError(404, "Product not found.");
    // Keep IDs for unchanged SKUs: orders and carts may refer to these variants.
    const existing = await client.query(
      "SELECT id, sku FROM product_variants WHERE product_id = $1 FOR UPDATE",
      [id],
    );
    const bySku = new Map(existing.rows.map((row) => [row.sku, row.id]));
    const nextSkus = product.variants.map((variant) => variant.sku);
    for (const old of existing.rows) {
      if (!nextSkus.includes(old.sku)) {
        try {
          await client.query("DELETE FROM product_variants WHERE id = $1", [old.id]);
        } catch (error) {
          if (error.code === "23503") {
            throw new HttpError(409, `Variant ${old.sku} is used in an order and cannot be removed.`);
          }
          throw error;
        }
      }
    }
    for (const variant of product.variants) {
      if (bySku.has(variant.sku)) {
        // Missing price preserves an existing override; null explicitly clears it.
        // Stock changes only via its dedicated endpoint, not a stale edit form.
        if (variant.price === undefined) {
          await client.query(
            "UPDATE product_variants SET size_id = $1, color_id = $2 WHERE id = $3",
            [variant.sizeId, variant.colorId, bySku.get(variant.sku)],
          );
        } else {
          await client.query(
            "UPDATE product_variants SET size_id = $1, color_id = $2, price = $3 WHERE id = $4",
            [variant.sizeId, variant.colorId, variant.price, bySku.get(variant.sku)],
          );
        }
      } else {
        await client.query(
          `INSERT INTO product_variants (product_id, size_id, color_id, sku, stock, price)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, variant.sizeId, variant.colorId, variant.sku, variant.stock, variant.price ?? null],
        );
      }
    }
    await client.query("COMMIT");
    res.json(await findProduct(id, true));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

adminProducts.patch(
  "/products/:id/variants/:variantId/stock",
  async (req, res) => {
    const id = positiveId(req.params.id);
    const variantId = positiveId(req.params.variantId);
    const stock = req.body?.stock;
    if (!Number.isInteger(stock) || stock < 0 || stock > 2147483647) {
      throw new HttpError(400, "Stock must be a nonnegative integer.");
    }
    const reason = req.body?.reason;
    if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 500) {
      throw new HttpError(400, "Provide a reason for the stock adjustment (up to 500 characters).");
    }
    const expectedStock = req.body?.expectedStock;
    if (expectedStock !== undefined && (!Number.isInteger(expectedStock) || expectedStock < 0)) {
      throw new HttpError(400, "Invalid expected stock.");
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        "SELECT id, stock FROM product_variants WHERE product_id = $1 AND id = $2 FOR UPDATE",
        [id, variantId],
      );
      if (!current.rowCount) throw new HttpError(404, "Variant not found.");
      if (expectedStock !== undefined && current.rows[0].stock !== expectedStock) {
        throw new HttpError(409, "Stock has changed. Reload this product before adjusting it.");
      }
      if (current.rows[0].stock === stock) throw new HttpError(409, "Stock is already at that quantity.");
      await client.query("UPDATE product_variants SET stock = $1 WHERE id = $2", [stock, variantId]);
      await client.query(
        `INSERT INTO stock_adjustments (variant_id, previous_stock, new_stock, reason, adjusted_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [variantId, current.rows[0].stock, stock, reason.trim(), req.user?.id ?? null],
      );
      await client.query("COMMIT");
      res.json({ id: variantId, stock });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },
);

adminProducts.get("/products/:id/variants/:variantId/adjustments", async (req, res) => {
    const result = await pool.query(
      `SELECT a.id, a.previous_stock AS "previousStock", a.new_stock AS "newStock",
        a.reason, a.created_at AS "createdAt", u.username AS "adjustedBy"
       FROM stock_adjustments a
       JOIN product_variants v ON v.id = a.variant_id
       LEFT JOIN users u ON u.id = a.adjusted_by
       WHERE v.product_id = $1 AND v.id = $2 ORDER BY a.created_at DESC LIMIT 30`,
      [positiveId(req.params.id), positiveId(req.params.variantId)],
    );
    res.json(result.rows);
  });

adminProducts.patch("/products/:id/variants/:variantId/price", async (req, res) => {
  const id = positiveId(req.params.id);
  const variantId = positiveId(req.params.variantId);
  const price = req.body?.price === null ? null : validatePrice(req.body?.price, "Variant price");
  const result = await pool.query(
    "UPDATE product_variants SET price = $1 WHERE product_id = $2 AND id = $3 RETURNING id, price",
    [price, id, variantId],
  );
  if (!result.rowCount) throw new HttpError(404, "Variant not found.");
  res.json({ id: result.rows[0].id, price: result.rows[0].price == null ? null : Number(result.rows[0].price) });
});

adminProducts.delete("/products/:id", async (req, res) => {
  const result = await pool.query(
    "UPDATE products SET is_active = FALSE, updated_at = NOW() WHERE id = $1 RETURNING id",
    [positiveId(req.params.id)],
  );
  if (!result.rowCount) throw new HttpError(404, "Product not found.");
  res.status(204).end();
});
