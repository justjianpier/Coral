import { createHash } from "node:crypto";
import { Router } from "express";
import { cjProductDetail, cjProductList } from "./cj-client.js";
import { pool } from "./db/pool.js";
import { HttpError, positiveId, validateProduct } from "./validation.js";

export const cj = Router();

function cjId(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(value)) {
    throw new HttpError(400, "Invalid CJ product or variant ID.");
  }
  return value;
}

function imageUrl(value) {
  return typeof value === "string" && /^https:\/\/\S+$/i.test(value) ? value : "";
}

export function mapCjProduct(data) {
  if (!data || typeof data.pid !== "string" ||
      !/^[a-zA-Z0-9-]{1,100}$/.test(data.pid) ||
      typeof data.productNameEn !== "string" || !data.productNameEn ||
      !imageUrl(data.bigImage)) {
    throw new HttpError(502, "CJ returned incomplete product details.");
  }
  const optionNames = typeof data.productKeyEn === "string"
    ? data.productKeyEn.split("-").map((name) => name.trim().toLowerCase())
    : [];
  const colorIndex = optionNames.findIndex((name) => /colou?r/.test(name));
  const sizeIndex = optionNames.findIndex((name) => /size/.test(name));
  return {
    pid: data.pid,
    name: data.productNameEn,
    imageUrl: data.bigImage,
    supplierPrice: data.sellPrice,
    variants: (Array.isArray(data.variants) ? data.variants : [])
      .filter((variant) => typeof variant?.vid === "string" &&
        /^[a-zA-Z0-9-]{1,100}$/.test(variant.vid))
      .map((variant) => {
        const values = typeof variant.variantKey === "string"
          ? variant.variantKey.split("-").map((value) => value.trim())
          : [];
        const parts = values.length === optionNames.length ? values : [];
        return {
          vid: variant.vid,
          sku: variant.variantSku || "",
          optionKey: variant.variantKey || variant.variantNameEn || "",
          colorHint: colorIndex >= 0 ? parts[colorIndex] || "" : "",
          sizeHint: sizeIndex >= 0 ? parts[sizeIndex] || "" : "",
          supplierPrice: variant.variantSellPrice,
        };
      }),
  };
}

export function mapCjSearch(data) {
  const items = Array.isArray(data?.content)
    ? data.content.flatMap((group) => Array.isArray(group?.productList) ? group.productList : [])
      .filter((item) => typeof item?.id === "string" && typeof item.nameEn === "string")
      .map((item) => ({
        pid: item.id,
        name: item.nameEn,
        imageUrl: imageUrl(item.bigImage),
        supplierPrice: item.sellPrice,
      }))
    : [];
  return { items, totalPages: Math.max(1, Number(data?.totalPages) || 1) };
}

cj.get("/search", async (req, res) => {
  const { keyword, page = "1" } = req.query;
  if (typeof keyword !== "string" || keyword.trim().length < 2 ||
      keyword.trim().length > 100 || typeof page !== "string" ||
      !/^\d+$/.test(page) || Number(page) < 1 || Number(page) > 1000) {
    throw new HttpError(400, "Enter a keyword of 2–100 characters and a page from 1 to 1000.");
  }
  const data = await cjProductList(keyword.trim(), Number(page));
  res.json(mapCjSearch(data));
});

cj.get("/product", async (req, res) => {
  const pid = cjId(req.query.pid);
  const product = mapCjProduct(await cjProductDetail(pid));
  if (product.pid.toUpperCase() !== pid.toUpperCase()) {
    throw new HttpError(502, "CJ returned the wrong product.");
  }
  const existing = await pool.query("SELECT 1 FROM products WHERE cj_product_id = $1", [product.pid]);
  res.json({ ...product, alreadyImported: Boolean(existing.rowCount) });
});

export function prepareCjImport(body, source) {
  if (!Array.isArray(body.variants) || body.variants.length < 1 || body.variants.length > 30) {
    throw new HttpError(400, "Choose between 1 and 30 CJ variants.");
  }
  const available = new Set(source.variants.map((variant) => variant.vid));
  const chosen = new Set();
  const variants = body.variants.map((variant) => {
    const vid = cjId(variant?.vid);
    if (!available.has(vid) || chosen.has(vid)) {
      throw new HttpError(400, "Select distinct variants from the chosen CJ product.");
    }
    chosen.add(vid);
    return {
      sizeId: positiveId(variant.sizeId),
      colorId: positiveId(variant.colorId),
      stock: variant.stock,
      ...(Object.hasOwn(variant, "price") ? { price: variant.price } : {}),
      // Internal SKU is stable and fits the 80-character catalog limit.
      sku: `CJ-${createHash("sha256").update(vid).digest("hex")}`,
      cjVariantId: vid,
    };
  });
  const product = validateProduct({
    name: body.name,
    description: body.description,
    basePrice: body.basePrice,
    categoryId: body.categoryId,
    imageUrl: source.imageUrl,
    isActive: body.isActive ?? false,
    variants,
  });
  if (product.description.length > 4000) throw new HttpError(400, "Description is too long.");
  return { product, variants };
}

cj.post("/import", async (req, res) => {
  const body = req.body;
  const pid = cjId(body?.pid);
  const source = mapCjProduct(await cjProductDetail(pid));
  if (source.pid.toUpperCase() !== pid.toUpperCase()) {
    throw new HttpError(502, "CJ returned the wrong product.");
  }
  const { product, variants } = prepareCjImport(body, source);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `INSERT INTO products (name, description, base_price, category_id, image_url, is_active, cj_product_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [product.name, product.description, product.basePrice, product.categoryId,
        product.imageUrl, product.isActive, source.pid],
    );
    const id = result.rows[0].id;
    for (const [index, variant] of product.variants.entries()) {
      await client.query(
        `INSERT INTO product_variants (product_id, size_id, color_id, sku, stock, cj_variant_id, price)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, variant.sizeId, variant.colorId, variant.sku, variant.stock,
          variants[index].cjVariantId, variant.price ?? null],
      );
    }
    await client.query("COMMIT");
    res.status(201).json({ id });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
