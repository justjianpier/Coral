import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { hashPassword } from "../src/auth.js";

test("password hashes are salted and do not include the plaintext password", async () => {
  const a = await hashPassword("an-example-password");
  const b = await hashPassword("an-example-password");
  assert.notEqual(a, b);
  assert.ok(!a.includes("an-example-password"));
});

test("CSRF endpoint issues cookie and rejects mutation without the token", async () => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/api/auth/csrf`);
    assert.equal(response.status, 200);
    const { token } = await response.json();
    assert.match(token, /^[a-f0-9]{64}\.[a-f0-9]{64}$/);
    assert.match(response.headers.get("set-cookie"), /coral_csrf=/);
    const withoutToken = await fetch(`${base}/api/auth/logout`, { method: "POST" });
    assert.equal(withoutToken.status, 403);
    const withToken = await fetch(`${base}/api/auth/logout`, {
      method: "POST",
      headers: { "X-CSRF-TOKEN": token, Cookie: `coral_csrf=${token}` },
    });
    assert.equal(withToken.status, 204);
  } finally {
    server.close();
  }
});
