import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { mapCjProduct, mapCjSearch, prepareCjImport } from "../src/cj.js";
import { HttpError } from "../src/validation.js";
import { openapi } from "../src/docs.js";

test("CJ detail maps supplier variants without treating supplier stock as local stock", () => {
  const result = mapCjProduct({
    pid: "ABC-123",
    productNameEn: "CJ shirt",
    bigImage: "https://example.com/shirt.jpg",
    sellPrice: "12.00",
    productKeyEn: "Color-Size",
    variants: [
      { vid: "VAR-1", variantSku: "CJ-RED-M", variantKey: "Red-M", variantSellPrice: 12, inventories: [{ totalInventory: 999 }] },
    ],
  });
  assert.equal(result.pid, "ABC-123");
  assert.deepEqual(result.variants[0], {
    vid: "VAR-1",
    sku: "CJ-RED-M",
    optionKey: "Red-M",
    colorHint: "Red",
    sizeHint: "M",
    supplierPrice: 12,
  });
  assert.equal(result.variants[0].stock, undefined);
});

test("CJ listV2 grouped results are mapped to search cards", () => {
  assert.deepEqual(mapCjSearch({
    totalPages: 2,
    content: [{ productList: [{ id: "ABC", nameEn: "CJ shirt", bigImage: "https://example.com/shirt.jpg", sellPrice: "12.00" }] }],
  }), {
    totalPages: 2,
    items: [{ pid: "ABC", name: "CJ shirt", imageUrl: "https://example.com/shirt.jpg", supplierPrice: "12.00" }],
  });
});

test("incomplete CJ details are rejected", () => {
  assert.throws(() => mapCjProduct({ pid: "ABC", productNameEn: "Test", bigImage: "javascript:alert(1)" }),
    (error) => error instanceof HttpError && error.status === 502);
});

test("import uses only selected CJ variants and locally entered stock", () => {
  const source = mapCjProduct({
    pid: "ABC",
    productNameEn: "CJ shirt",
    bigImage: "https://example.com/shirt.jpg",
    variants: [{ vid: "VAR-1" }, { vid: "VAR-2" }],
  });
  const input = {
    pid: "ABC",
    name: "Coral shirt",
    basePrice: 89.90,
    categoryId: 1,
    isActive: false,
    variants: [{ vid: "VAR-1", sizeId: 1, colorId: 1, stock: 3 }],
  };
  const { product, variants } = prepareCjImport(input, source);
  assert.equal(product.variants.length, 1);
  assert.equal(product.variants[0].stock, 3);
  assert.equal(product.isActive, false);
  assert.equal(product.imageUrl, source.imageUrl);
  assert.equal(variants[0].cjVariantId, "VAR-1");
  const withPrice = prepareCjImport({
    ...input, variants: [{ ...input.variants[0], price: 129.5 }],
  }, source);
  assert.equal(withPrice.product.variants[0].price, 129.5);
  assert.throws(() => prepareCjImport({
    ...input, variants: [{ ...input.variants[0], price: 0 }],
  }, source), HttpError);
  assert.throws(() => prepareCjImport({
    ...input, variants: [{ ...input.variants[0], vid: "FAKE" }],
  }, source), (error) => error instanceof HttpError && error.status === 400);
});

test("CJ import is documented and protected by admin session and CSRF", async () => {
  assert.ok(openapi.paths["/api/admin/cj/search"].get);
  assert.ok(openapi.paths["/api/admin/cj/product"].get);
  assert.ok(openapi.paths["/api/admin/cj/import"].post);
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const unauthenticated = await fetch(`${base}/api/admin/cj/search?keyword=shirt`);
    assert.equal(unauthenticated.status, 401);
    const unauthenticatedImport = await fetch(`${base}/api/admin/cj/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid: "ABC" }),
    });
    assert.equal(unauthenticatedImport.status, 403);
  } finally {
    server.close();
  }
});
