import test from "node:test";
import assert from "node:assert/strict";
import { totalsFromCents } from "../src/orders.js";

test("breaks down IGV already included in listed prices", () => {
  assert.deepEqual(totalsFromCents(11800), {
    subtotal: "100.00", igvAmount: "18.00", totalAmount: "118.00",
  });
  assert.deepEqual(totalsFromCents(119), {
    subtotal: "1.01", igvAmount: "0.18", totalAmount: "1.19",
  });
});
