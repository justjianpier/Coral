import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

test("only an admin with CSRF can publish or hide, without changing local stock", async (t) => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  let role = "ROLE_USER";
  let isActive = false;
  const stock = 3;
  const updates = [];
  const priorAdminKey = process.env.ADMIN_API_KEY;
  process.env.ADMIN_API_KEY = "test-admin-key-for-visibility-check";
  t.mock.method(pool, "query", async (sql, params) => {
    if (sql.includes("FROM sessions")) {
      return { rowCount: 1, rows: [{ id: 1, username: "admin", role }] };
    }
    if (sql.includes("UPDATE products SET is_active")) {
      updates.push({ sql, params });
      if (params[1] !== 1) return { rowCount: 0, rows: [] };
      isActive = params[0];
      return { rowCount: 1, rows: [{ id: 1, isActive }] };
    }
    if (sql.includes("WHERE p.is_active = TRUE")) {
      const rows = isActive ? [{ id: 1, name: "Shirt", basePrice: "89.90", totalStock: stock }] : [];
      return { rowCount: rows.length, rows };
    }
    if (sql.includes("ORDER BY p.id DESC")) return { rows: [], rowCount: 0 };
    throw new Error(`Unexpected query: ${sql}`);
  });

  assert.ok(openapi.paths["/api/admin/products/{id}/visibility"].patch);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const path = `${base}/api/admin/products/1/visibility`;
    const legacyCatalog = await fetch(`${base}/api/admin/products`, {
      headers: { "X-Admin-Key": process.env.ADMIN_API_KEY },
    });
    assert.equal(legacyCatalog.status, 200);
    const session = `coral_session=${"a".repeat(64)}`;
    const withoutCsrf = await fetch(path, { method: "PATCH", headers: { Cookie: session } });
    assert.equal(withoutCsrf.status, 403);

    const csrfResponse = await fetch(`${base}/api/auth/csrf`);
    const { token } = await csrfResponse.json();
    const headers = {
      "Content-Type": "application/json",
      "X-CSRF-TOKEN": token,
      Cookie: `coral_csrf=${token}`,
    };
    const patch = (url, body, extraHeaders = {}) => fetch(url, {
      method: "PATCH", headers: { ...headers, ...extraHeaders }, body: JSON.stringify(body),
    });
    assert.equal((await patch(path, { isActive: true })).status, 401);
    assert.equal((await patch(path, { isActive: true }, {
      "X-Admin-Key": process.env.ADMIN_API_KEY,
    })).status, 401);
    assert.equal((await patch(path, { isActive: true }, { Cookie: `${headers.Cookie}; ${session}` })).status, 403);
    assert.equal(updates.length, 0);

    role = "ROLE_ADMIN";
    const adminHeaders = { Cookie: `${headers.Cookie}; ${session}` };
    assert.equal((await patch(path, { isActive: "true" }, adminHeaders)).status, 400);
    assert.equal((await patch(`${base}/api/admin/products/99/visibility`, { isActive: true }, adminHeaders)).status, 404);
    const published = await patch(path, { isActive: true }, adminHeaders);
    assert.equal(published.status, 200);
    assert.deepEqual(await published.json(), { id: 1, isActive: true });
    assert.equal((await (await fetch(`${base}/api/products`)).json()).length, 1);

    const hidden = await patch(path, { isActive: false }, adminHeaders);
    assert.equal(hidden.status, 200);
    assert.deepEqual(await hidden.json(), { id: 1, isActive: false });
    assert.deepEqual(await (await fetch(`${base}/api/products`)).json(), []);
    assert.deepEqual(updates.map(({ params }) => params), [[true, 99], [true, 1], [false, 1]]);
    assert.ok(updates.every(({ sql }) => !sql.includes("stock")));
    assert.equal(stock, 3);
  } finally {
    server.close();
    if (priorAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = priorAdminKey;
  }
});
