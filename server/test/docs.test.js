import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { openapi } from "../src/docs.js";

test("OpenAPI describes real public and protected endpoints", async () => {
  assert.equal(openapi.openapi, "3.0.3");
  assert.ok(openapi.paths["/api/products/{id}"].get);
  assert.ok(openapi.paths["/api/orders/{id}/payment"].post);
  assert.ok(openapi.paths["/api/orders/{id}/status"].put);
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const spec = await fetch(`${base}/api/openapi.json`);
    assert.equal(spec.status, 200);
    assert.equal((await spec.json()).info.title, "Coral — tienda textil");
    const ui = await fetch(`${base}/api/docs/`);
    assert.equal(ui.status, 200);
    assert.match(await ui.text(), /swagger-ui/i);
  } finally {
    server.close();
  }
});
