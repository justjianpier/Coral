import test from "node:test";
import assert from "node:assert/strict";
import { HttpError, positiveId, validateProduct } from "../src/validation.js";

const product = {
  name: "Polo Coral", basePrice: 118, categoryId: 1,
  imageUrl: "https://example.com/polo.jpg",
  variants: [{ sizeId: 1, colorId: 1, sku: "POLO-XS-NEG", stock: 3 }],
};

test("validates a complete product and normalizes input", () => {
  assert.deepEqual(validateProduct({ ...product, name: " Polo Coral " }), {
    name: "Polo Coral", description: "", basePrice: 118, categoryId: 1,
    brandId: null, imageUrl: "https://example.com/polo.jpg", isActive: true,
    variants: product.variants,
  });
});

test("rejects duplicate variants and negative stock", () => {
  assert.throws(() => validateProduct({ ...product, variants: [...product.variants, product.variants[0]] }), HttpError);
  assert.throws(() => validateProduct({ ...product, variants: [{ ...product.variants[0], stock: -1 }] }), HttpError);
});

test("rejects invalid prices and IDs", () => {
  assert.throws(() => validateProduct({ ...product, basePrice: 0.001 }), HttpError);
  assert.throws(() => validateProduct({ ...product, basePrice: null }), HttpError);
  assert.throws(() => positiveId("0"), HttpError);
  assert.throws(() => positiveId(true), HttpError);
});

test("variant price is optional, can inherit, and must be positive PEN with two decimals", () => {
  const variant = product.variants[0];
  assert.deepEqual(validateProduct(product).variants[0], variant);
  assert.deepEqual(validateProduct({ ...product, variants: [{ ...variant, price: null }] }).variants[0],
    { ...variant, price: null });
  assert.deepEqual(validateProduct({ ...product, variants: [{ ...variant, price: "129.50" }] }).variants[0],
    { ...variant, price: 129.5 });
  for (const price of [undefined, "", 0, -1, 1.001, "foo", 10000000000, true]) {
    assert.throws(() => validateProduct({ ...product, variants: [{ ...variant, price }] }), HttpError);
  }
});
