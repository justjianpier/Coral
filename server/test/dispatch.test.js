import test from "node:test";
import assert from "node:assert/strict";
import { canDispatch } from "../src/dispatch.js";

test("dispatch requires approved payment and each intermediate stage", () => {
  assert.equal(canDispatch("PENDING", "PREPARED"), false);
  assert.equal(canDispatch("PAID", "PREPARED"), true);
  assert.equal(canDispatch("PAID", "SHIPPED"), false);
  assert.equal(canDispatch("PREPARED", "SHIPPED"), true);
  assert.equal(canDispatch("SHIPPED", "DELIVERED"), true);
  assert.equal(canDispatch("DELIVERED", "SHIPPED"), false);
});
