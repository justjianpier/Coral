import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

test("admin can set or clear variant price; product and checkout use the same effective prices", async (t) => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  const prices = new Map([[1, null], [2, 150.25]]);
  const orderItems = [];
  let orderTotals;
  const result = (rows) => ({ rowCount: rows.length, rows });
  t.mock.method(pool, "query", async (sql, params) => {
    if (sql.includes("FROM sessions")) {
      return result([{ id: 7, username: "admin", role: "ROLE_ADMIN" }]);
    }
    if (sql.startsWith("UPDATE product_variants SET price")) {
      const [price, productId, variantId] = params;
      if (productId !== 10 || !prices.has(variantId)) return result([]);
      prices.set(variantId, price);
      return result([{ id: variantId, price: price == null ? null : String(price) }]);
    }
    if (sql.includes("FROM products p")) {
      const effective = [...prices.values()].map((price) => price ?? 118);
      return result([{
        id: 10, name: "Shirt", basePrice: "118.00",
        minPrice: String(Math.min(...effective)), maxPrice: String(Math.max(...effective)),
        totalStock: 8,
      }]);
    }
    if (sql.includes("FROM product_variants v") && sql.includes("JOIN sizes s")) {
      return result([...prices.entries()].map(([id, price]) => ({
        id, sku: `SKU-${id}`, stock: 4, price: price == null ? null : String(price),
        size: "M", color: "Blue",
      })));
    }
    if (sql.includes("FROM orders o")) {
      return result([{ id: 8, userId: 7, username: "admin", subtotal: orderTotals.subtotal,
        igvAmount: orderTotals.igvAmount, totalAmount: orderTotals.totalAmount }]);
    }
    if (sql.includes("FROM order_items")) return result(orderItems);
    throw new Error(`Unexpected query: ${sql}`);
  });
  t.mock.method(pool, "connect", async () => ({
    release() {},
    async query(sql, params) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return result([]);
      if (sql.includes("COALESCE(v.price, p.base_price)")) {
        const price = prices.get(params[0]);
        assert.ok(prices.has(params[0]));
        return result([{ id: params[0], stock: 4, sku: `SKU-${params[0]}`, name: "Shirt",
          unitPrice: String(price ?? 118), size: "M", color: "Blue" }]);
      }
      if (sql.startsWith("INSERT INTO orders")) {
        orderTotals = { subtotal: params[6], igvAmount: params[7], totalAmount: params[8] };
        return result([{ id: 8 }]);
      }
      if (sql.startsWith("UPDATE product_variants SET stock")) return result([]);
      if (sql.startsWith("INSERT INTO order_items")) {
        orderItems.push({
          variantId: params[1], productName: params[2], size: params[3], color: params[4],
          sku: params[5], quantity: params[6], unitPrice: params[7], lineTotal: params[8],
        });
        return result([]);
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    },
  }));

  assert.ok(openapi.paths["/api/admin/products/{id}/variants/{variantId}/price"].patch);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const { token } = await (await fetch(`${base}/api/auth/csrf`)).json();
    const headers = {
      "Content-Type": "application/json", "X-CSRF-TOKEN": token,
      Cookie: `coral_csrf=${token}; coral_session=${"a".repeat(64)}`,
    };
    const path = `${base}/api/admin/products/10/variants/2/price`;
    const patch = (url, price, authHeaders = headers) => fetch(url, {
      method: "PATCH", headers: authHeaders, body: JSON.stringify({ price }),
    });

    assert.equal((await patch(path, 129.5, { ...headers, Cookie: `coral_csrf=${token}` })).status, 401);
    for (const invalid of ["", 0, 1.001, "NaN"]) {
      assert.equal((await patch(path, invalid)).status, 400);
    }
    assert.equal((await patch(`${base}/api/admin/products/10/variants/99/price`, 129.5)).status, 404);
    assert.deepEqual(await (await patch(path, 129.5)).json(), { id: 2, price: 129.5 });

    const product = await (await fetch(`${base}/api/products/10`)).json();
    assert.equal(product.minPrice, 118);
    assert.equal(product.maxPrice, 129.5);
    assert.deepEqual(product.variants.map(({ price, effectivePrice }) => ({ price, effectivePrice })), [
      { price: null, effectivePrice: 118 }, { price: 129.5, effectivePrice: 129.5 },
    ]);

    const checkout = await fetch(`${base}/api/orders`, {
      method: "POST", headers,
      body: JSON.stringify({
        recipientName: "Alex", phone: "999888777", address: "Main 1", city: "Lima", region: "Lima",
        items: [{ variantId: 1, quantity: 1 }, { variantId: 2, quantity: 2 }],
      }),
    });
    assert.equal(checkout.status, 201);
    const order = await checkout.json();
    assert.equal(order.totalAmount, 377);
    assert.deepEqual(order.items.map(({ unitPrice, lineTotal }) => [unitPrice, lineTotal]),
      [[118, 118], [129.5, 259]]);

    assert.deepEqual(await (await patch(path, null)).json(), { id: 2, price: null });
    const restored = await (await fetch(`${base}/api/products/10`)).json();
    assert.equal(restored.variants[1].effectivePrice, 118);
    assert.equal(order.items[1].unitPrice, 129.5);
  } finally {
    server.close();
  }
});
