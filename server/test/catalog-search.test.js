import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

test("public catalog offers filters and parameterizes search, size, color and stock", async (t) => {
  assert.ok(openapi.paths["/api/products/filters"].get);
  assert.ok(openapi.paths["/api/products"].get.parameters.some((param) => param.name === "search"));
  let productParams;
  t.mock.method(pool, "query", async (sql, params) => {
    if (sql.includes("SELECT DISTINCT s.name FROM sizes")) return { rows: [{ name: "M" }] };
    if (sql.includes("SELECT DISTINCT c.name FROM colors")) return { rows: [{ name: "Negro" }] };
    if (sql.includes("FROM products p")) {
      productParams = params;
      assert.match(sql, /p\.name ILIKE \$1/);
      assert.match(sql, /v\.stock > 0/);
      return { rows: [{
        id: 1, name: "Polo Coral", basePrice: "118.00",
        totalStock: "2", minPrice: "118.00", maxPrice: "118.00",
      }] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.deepEqual(await (await fetch(`${base}/api/products/filters`)).json(),
      { sizes: ["M"], colors: ["Negro"] });
    const url = `${base}/api/products?search=${encodeURIComponent("Polo%_")}&size=M&color=Negro&inStock=true`;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.equal((await response.json())[0].basePrice, 118);
    assert.deepEqual(productParams, ["%Polo\\%\\_%", "M", "Negro"]);
    assert.equal((await fetch(`${base}/api/products?search=%20%20`)).status, 400);
  } finally { server.close(); }
});
