import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { app } from "../src/app.js";
import { pool } from "../src/db/pool.js";

const result = (rows) => ({ rows, rowCount: rows.length });

test("order → fictitious payment → staff review → delivery; rejects invalid transitions", async (t) => {
  process.env.SESSION_SECRET = "test-secret-should-have-over-thirty-two-characters";
  const customerHash = createHash("sha256").update("a".repeat(64)).digest("hex");
  let stock = 4;
  let order = null;
  let item = null;
  let payment = null;
  let shipment = null;

  t.mock.method(pool, "query", async (sql, params = []) => {
    if (sql.includes("FROM sessions")) return result([params[0] === customerHash
      ? { id: 7, username: "cliente", role: "ROLE_USER" }
      : { id: 9, username: "gestor", role: "ROLE_MANAGER" }]);
    if (sql.includes("FROM orders o JOIN users")) {
      if (!order) return result([]);
      return result([{ ...order, userId: 7, username: "cliente" }]);
    }
    if (sql.includes("FROM order_items WHERE order_id")) return result(item ? [item] : []);
    if (sql.includes("FROM payments WHERE id =")) return result(payment ? [payment] : []);
    if (sql.includes("FROM payments WHERE order_id =")) return result(payment ? [payment] : []);
    if (sql.includes("FROM payments") && sql.includes("ORDER BY submitted_at")) {
      return result(payment ? [payment] : []);
    }
    if (sql.includes("SELECT user_id FROM orders WHERE id")) return result([{ user_id: 7 }]);
    if (sql.includes("FROM shipments WHERE order_id")) return result(shipment ? [shipment] : []);
    throw new Error(`Unexpected query: ${sql}`);
  });
  t.mock.method(pool, "connect", async () => ({
    release() {},
    async query(sql, params = []) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return result([]);
      if (sql.includes("COALESCE(v.price, p.base_price)")) return result([{
        id: 2, stock, sku: "CORAL-M-NEG", name: "Polo Coral",
        unitPrice: "118.00", size: "M", color: "Negro",
      }]);
      if (sql.startsWith("INSERT INTO orders")) {
        order = { id: 5, status: "PENDING", recipientName: params[1],
          phone: params[2], address: params[3], city: params[4], region: params[5],
          subtotal: params[6], igvAmount: params[7], totalAmount: params[8],
          expiresAt: new Date(Date.now() + 3600000).toISOString() };
        return result([{ id: 5 }]);
      }
      if (sql.startsWith("UPDATE product_variants SET stock")) {
        stock -= params[0];
        return result([]);
      }
      if (sql.startsWith("INSERT INTO order_items")) {
        item = { variantId: params[1], productName: params[2], size: params[3], color: params[4],
          sku: params[5], quantity: params[6], unitPrice: params[7], lineTotal: params[8] };
        return result([]);
      }
      if (sql.includes("SELECT user_id, status, expires_at FROM orders")) {
        return result([{ user_id: 7, status: order.status, expires_at: order.expiresAt }]);
      }
      if (sql.startsWith("INSERT INTO payments")) {
        payment = { id: 12, orderId: 5, method: params[1], reference: params[2], status: "SUBMITTED" };
        return result([{ id: 12 }]);
      }
      if (sql.includes("SELECT order_id FROM payments")) return result(payment ? [{ order_id: 5 }] : []);
      if (sql.includes("SELECT status, expires_at FROM orders")) {
        return result([{ status: order.status, expires_at: order.expiresAt }]);
      }
      if (sql.includes("SELECT status FROM payments")) return result([{ status: payment.status }]);
      if (sql.startsWith("UPDATE payments SET status")) {
        payment.status = params[0];
        return result([]);
      }
      if (sql.includes("SELECT status FROM orders WHERE id")) return result([{ status: order.status }]);
      if (sql.includes("UPDATE orders SET status = 'PAID'")) { order.status = "PAID"; return result([]); }
      if (sql.includes("UPDATE orders SET status = $1")) { order.status = params[0]; return result([]); }
      if (sql.startsWith("INSERT INTO shipments")) {
        shipment = { orderId: 5, carrier: null, trackingNumber: null,
          preparedAt: new Date().toISOString(), shippedAt: null, deliveredAt: null };
        return result([]);
      }
      if (sql.startsWith("UPDATE shipments SET carrier")) {
        shipment.carrier = params[1];
        shipment.trackingNumber = params[2];
        shipment.shippedAt = new Date().toISOString();
        return result([]);
      }
      if (sql.startsWith("UPDATE shipments SET delivered_at")) {
        shipment.deliveredAt = new Date().toISOString();
        return result([]);
      }
      throw new Error(`Unexpected transaction query: ${sql}`);
    },
  }));

  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const { token } = await (await fetch(`${base}/api/auth/csrf`)).json();
    const headers = (session) => ({
      "Content-Type": "application/json", "X-CSRF-TOKEN": token,
      Cookie: `coral_csrf=${token}; coral_session=${session.repeat(64)}`,
    });
    const send = (path, method, body, session = "a") => fetch(`${base}${path}`, {
      method, headers: headers(session), body: JSON.stringify(body),
    });
    const customer = headers("a");
    const staff = headers("b");
    const checkout = await send("/api/orders", "POST", {
      items: [{ variantId: 2, quantity: 2 }], recipientName: "Ana", phone: "999123456",
      address: "Calle 123", city: "Lima", region: "Lima",
    });
    assert.equal(checkout.status, 201);
    assert.equal((await checkout.json()).totalAmount, 236);
    assert.equal(stock, 2);
    assert.equal((await send("/api/orders/5/status", "PUT", { status: "PREPARED" }, "b")).status, 409);
    assert.equal((await send("/api/orders/5/payment", "POST", {
      method: "YAPE", reference: "987654321",
    })).status, 400);
    assert.equal((await send("/api/orders/5/payment", "POST", {
      method: "YAPE", reference: "SIM-001",
    })).status, 201);
    assert.equal((await fetch(`${base}/api/admin/payments`, { headers: customer })).status, 403);
    assert.equal((await fetch(`${base}/api/admin/payments`, { headers: staff })).status, 200);
    assert.equal((await send("/api/admin/payments/12/review", "POST", { decision: "REJECT" }, "b")).status, 200);
    assert.equal(order.status, "PENDING");
    assert.equal((await send("/api/orders/5/payment", "POST", {
      method: "PLIN", reference: "SIM-002",
    })).status, 201);
    assert.equal((await send("/api/admin/payments/12/review", "POST", { decision: "APPROVE" }, "b")).status, 200);
    assert.equal(order.status, "PAID");
    assert.equal((await send("/api/orders/5/status", "PUT", {
      status: "SHIPPED", carrier: "Courier", trackingNumber: "SIM-TRACK-1",
    }, "b")).status, 409);
    assert.equal((await send("/api/orders/5/status", "PUT", { status: "PREPARED" }, "b")).status, 200);
    assert.equal((await send("/api/orders/5/status", "PUT", { status: "SHIPPED" }, "b")).status, 400);
    assert.equal((await send("/api/orders/5/status", "PUT", {
      status: "SHIPPED", carrier: "Courier", trackingNumber: "SIM-TRACK-1",
    }, "b")).status, 200);
    assert.equal((await send("/api/orders/5/status", "PUT", { status: "DELIVERED" }, "b")).status, 200);
    assert.equal((await (await fetch(`${base}/api/orders/5/dispatch`, { headers: customer })).json()).carrier, "Courier");
    assert.equal(stock, 2);
  } finally { server.close(); }
});
