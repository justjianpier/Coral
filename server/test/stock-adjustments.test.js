import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

const result = (rows) => ({ rows, rowCount: rows.length });

test("warehouse records a reason for stock adjustments and cannot overwrite concurrent changes", async (t) => {
  assert.ok(openapi.paths["/api/admin/products/{id}/variants/{variantId}/adjustments"].get);
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  let role = "ROLE_WAREHOUSE";
  let stock = 5;
  const adjustments = [];
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM sessions")) return result([{ id: 8, username: "almacen", role }]);
    if (sql.includes("FROM stock_adjustments")) return result(adjustments);
    throw new Error(`Unexpected query: ${sql}`);
  });
  t.mock.method(pool, "connect", async () => ({
    release() {},
    async query(sql, params = []) {
      if (["BEGIN", "ROLLBACK", "COMMIT"].includes(sql)) return result([]);
      if (sql.includes("SELECT id, stock FROM product_variants")) {
        return params[0] === 3 && params[1] === 2 ? result([{ id: 2, stock }]) : result([]);
      }
      if (sql.startsWith("UPDATE product_variants SET stock")) { stock = params[0]; return result([]); }
      if (sql.startsWith("INSERT INTO stock_adjustments")) {
        adjustments.push({
          id: adjustments.length + 1, previousStock: params[1], newStock: params[2],
          reason: params[3], adjustedBy: "almacen", createdAt: new Date().toISOString(),
        });
        return result([]);
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    },
  }));
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const { token } = await (await fetch(`${base}/api/auth/csrf`)).json();
    const headers = { "Content-Type": "application/json", "X-CSRF-TOKEN": token,
      Cookie: `coral_csrf=${token}; coral_session=${"a".repeat(64)}` };
    const path = `${base}/api/admin/products/3/variants/2/stock`;
    const patch = (body) => fetch(path, { method: "PATCH", headers, body: JSON.stringify(body) });
    assert.equal((await patch({ stock: 4 })).status, 400);
    assert.equal((await patch({ stock: -1, reason: "Conteo" })).status, 400);
    assert.equal((await patch({ stock: 4, reason: "Conteo", expectedStock: 7 })).status, 409);
    assert.equal(stock, 5);
    assert.equal((await patch({ stock: 4, reason: " Conteo físico ", expectedStock: 5 })).status, 200);
    assert.equal(stock, 4);
    assert.equal(adjustments[0].reason, "Conteo físico");
    assert.equal((await patch({ stock: 2, reason: "Otro", expectedStock: 5 })).status, 409);
    const audit = await fetch(`${path.replace("/stock", "/adjustments")}`, { headers });
    assert.equal(audit.status, 200);
    assert.equal((await audit.json())[0].previousStock, 5);
    role = "ROLE_USER";
    assert.equal((await patch({ stock: 1, reason: "No autorizado" })).status, 403);
    assert.equal(stock, 4);
  } finally { server.close(); }
});
