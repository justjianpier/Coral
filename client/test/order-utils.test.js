import test from "node:test";
import assert from "node:assert/strict";
import {
  breakdown, canSelectOrderStatus, nextDispatchStatus, orderStatuses, trackingStageIndex,
} from "../src/features/orders/order-utils.js";

test("checkout breakdown matches IGV included in the server's final prices", () => {
  assert.deepEqual(breakdown(118), { subtotal: 100, igv: 18, total: 118 });
  assert.deepEqual(breakdown(1.19), { subtotal: 1.01, igv: 0.18, total: 1.19 });
  assert.equal(breakdown(129.5).subtotal + breakdown(129.5).igv, 129.5);
});

test("the order editor only offers the next valid dispatch step", () => {
  assert.equal(nextDispatchStatus("PENDING"), null);
  assert.equal(nextDispatchStatus("PAID"), "PREPARED");
  assert.equal(nextDispatchStatus("PREPARED"), "SHIPPED");
  assert.equal(nextDispatchStatus("SHIPPED"), "DELIVERED");
  assert.equal(nextDispatchStatus("DELIVERED"), null);
  assert.equal(canSelectOrderStatus("PREPARED", "SHIPPED"), true);
  assert.equal(canSelectOrderStatus("PAID", "DELIVERED"), false);
  assert.equal(canSelectOrderStatus("PENDING", "PAID"), false);
});

test("all server order states have a customer-facing label", () => {
  assert.deepEqual(Object.keys(orderStatuses), [
    "PENDING", "PAID", "PREPARED", "SHIPPED", "DELIVERED", "CANCELLED", "EXPIRED",
  ]);
});

test("tracking advances through each step without implying delivery for closed orders", () => {
  assert.deepEqual(
    ["PENDING", "PAID", "PREPARED", "SHIPPED", "DELIVERED"].map(trackingStageIndex),
    [1, 2, 3, 4, 5],
  );
  assert.equal(trackingStageIndex("CANCELLED"), -1);
  assert.equal(trackingStageIndex("EXPIRED"), -1);
});
