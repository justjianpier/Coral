import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { normalizeOptionName } from "../src/catalog-options.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

test("only admins can add reusable colors and sizes, without case or accent duplicates", async (t) => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  let role = "ROLE_USER";
  const priorAdminKey = process.env.ADMIN_API_KEY;
  process.env.ADMIN_API_KEY = "catalog-options-test-key";
  const rows = { colors: [{ id: 1, name: "Negro" }], sizes: [{ id: 1, name: "M" }] };
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM sessions")) {
      return { rowCount: 1, rows: [{ id: 1, role }] };
    }
    if (sql.includes("FROM sizes")) return { rows: rows.sizes };
    if (sql.includes("FROM colors")) return { rows: rows.colors };
    if (sql.includes("FROM brands")) return { rows: [] };
    throw new Error(`Unexpected pool query: ${sql}`);
  });
  t.mock.method(pool, "connect", async () => ({
    async query(sql, params) {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK" ||
          sql.includes("pg_advisory_xact_lock")) return { rows: [] };
      const table = sql.includes("colors") ? "colors" : "sizes";
      if (sql.startsWith("SELECT id, name")) return { rows: rows[table] };
      if (sql.startsWith("INSERT INTO")) {
        const entry = { id: rows[table].length + 1, name: params[0] };
        rows[table].push(entry);
        return { rows: [entry], rowCount: 1 };
      }
      throw new Error(`Unexpected client query: ${sql}`);
    },
    release() {},
  }));

  assert.equal(normalizeOptionName(" MARRÓN "), "marron");
  assert.ok(openapi.paths["/api/admin/catalog-options/colors"].post);
  assert.ok(openapi.paths["/api/admin/catalog-options/sizes"].post);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const colorsUrl = `${base}/api/admin/catalog-options/colors`;
    const existingOptions = await fetch(`${base}/api/admin/catalog-options`, {
      headers: { "X-Admin-Key": process.env.ADMIN_API_KEY },
    });
    assert.equal(existingOptions.status, 200);
    assert.equal((await existingOptions.json()).colors[0].name, "Negro");
    const noCsrf = await fetch(colorsUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Marrón" }) });
    assert.equal(noCsrf.status, 403);
    const csrf = await fetch(`${base}/api/auth/csrf`);
    const { token } = await csrf.json();
    const headers = {
      "Content-Type": "application/json",
      "X-CSRF-TOKEN": token,
      Cookie: `coral_csrf=${token}; coral_session=${"a".repeat(64)}`,
    };
    const post = (url, name) => fetch(url, { method: "POST", headers, body: JSON.stringify({ name }) });
    assert.equal((await post(colorsUrl, "Marrón")).status, 403);
    role = "ROLE_ADMIN";
    assert.equal((await post(colorsUrl, " ")).status, 400);
    const created = await post(colorsUrl, "Marrón");
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { id: 2, name: "Marrón" });
    const existing = await post(colorsUrl, " marron ");
    assert.equal(existing.status, 200);
    assert.deepEqual(await existing.json(), { id: 2, name: "Marrón" });
    const size = await post(`${base}/api/admin/catalog-options/sizes`, "XXL");
    assert.equal(size.status, 201);
    assert.deepEqual(await size.json(), { id: 2, name: "XXL" });
    assert.equal(rows.colors.length, 2);
    assert.equal(rows.sizes.length, 2);
  } finally {
    server.close();
    if (priorAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = priorAdminKey;
  }
});
