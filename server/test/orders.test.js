import test from "node:test";
import assert from "node:assert/strict";
import { totalsFromCents, releaseReservation } from "../src/orders.js";

test("breaks down IGV already included in listed prices", () => {
  assert.deepEqual(totalsFromCents(11800), {
    subtotal: "100.00", igvAmount: "18.00", totalAmount: "118.00",
  });
  assert.deepEqual(totalsFromCents(119), {
    subtotal: "1.01", igvAmount: "0.18", totalAmount: "1.19",
  });
});

test("cancel or expiry restores stock and removes fictitious payment from review", async () => {
  const executed = [];
  const client = {
    async query(sql, params) {
      executed.push([sql, params]);
      if (sql.startsWith("SELECT status FROM orders")) return { rowCount: 1, rows: [{ status: "PENDING" }] };
      if (sql.startsWith("SELECT variant_id")) return { rows: [{ variant_id: 2, quantity: 1 }] };
      return { rowCount: 1 };
    },
  };
  await releaseReservation(client, 3, "CANCELLED");
  assert.ok(executed.some(([sql]) => sql.includes("UPDATE product_variants SET stock = stock +")));
  assert.ok(executed.some(([sql]) => sql.includes("UPDATE payments SET status = 'REJECTED'")));
  assert.deepEqual(executed.at(-1)[1], ["CANCELLED", 3]);
});
