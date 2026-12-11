import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { openapi } from "../src/docs.js";

test("removed supplier endpoints are unavailable and absent from the API specification", async (t) => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM sessions")) {
      return { rowCount: 1, rows: [{ id: 1, username: "admin", role: "ROLE_ADMIN" }] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });
  assert.equal(openapi.tags.some((tag) => tag.name === "CJdropshipping"), false);
  assert.equal(Object.keys(openapi.paths).some((path) => path.startsWith("/api/admin/cj")), false);
  assert.equal(openapi.components.schemas.CjImportInput, undefined);

  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const session = `coral_session=${"a".repeat(64)}`;
    for (const path of ["search", "product", "import"]) {
      const response = await fetch(`${base}/api/admin/cj/${path}`, { headers: { Cookie: session } });
      assert.equal(response.status, 404);
    }
    const { token } = await (await fetch(`${base}/api/auth/csrf`)).json();
    const response = await fetch(`${base}/api/admin/cj/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token,
        Cookie: `coral_csrf=${token}; ${session}` },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 404);
  } finally {
    server.close();
  }
});
