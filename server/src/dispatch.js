import { Router } from "express";
import { pool } from "./db/pool.js";
import { requireRole, requireUser } from "./auth.js";
import { HttpError, positiveId } from "./validation.js";

const transitions = { PAID: "PREPARED", PREPARED: "SHIPPED", SHIPPED: "DELIVERED" };
export function canDispatch(current, next) {
  return transitions[current] === next;
}

export const dispatch = Router();
dispatch.use(requireUser);

dispatch.get("/:id/dispatch", async (req, res) => {
  const id = positiveId(req.params.id);
  const order = await pool.query("SELECT user_id FROM orders WHERE id = $1", [id]);
  if (!order.rowCount || (order.rows[0].user_id !== req.user.id &&
    !["ROLE_ADMIN", "ROLE_MANAGER", "ROLE_WAREHOUSE"].includes(req.user.role))) {
    throw new HttpError(404, "Order not found.");
  }
  const result = await pool.query(
    `SELECT order_id AS "orderId", carrier, tracking_number AS "trackingNumber",
      prepared_at AS "preparedAt", shipped_at AS "shippedAt", delivered_at AS "deliveredAt"
     FROM shipments WHERE order_id = $1`, [id],
  );
  res.json(result.rows[0] || null);
});

dispatch.put("/:id/status", requireRole("ROLE_ADMIN", "ROLE_MANAGER", "ROLE_WAREHOUSE"), async (req, res) => {
  const id = positiveId(req.params.id);
  const { status, carrier, trackingNumber } = req.body || {};
  if (!["PREPARED", "SHIPPED", "DELIVERED"].includes(status)) {
    throw new HttpError(400, "Choose PREPARED, SHIPPED or DELIVERED.");
  }
  if (status === "SHIPPED" &&
    (typeof carrier !== "string" || !carrier.trim() || carrier.trim().length > 120 ||
     typeof trackingNumber !== "string" || !trackingNumber.trim() || trackingNumber.trim().length > 120)) {
    throw new HttpError(400, "Carrier and tracking number are required for shipping.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!order.rowCount) throw new HttpError(404, "Order not found.");
    if (!canDispatch(order.rows[0].status, status)) {
      throw new HttpError(409, `Cannot move an order from ${order.rows[0].status} to ${status}.`);
    }
    if (status === "PREPARED") {
      await client.query("INSERT INTO shipments (order_id, prepared_at) VALUES ($1, NOW())", [id]);
    } else if (status === "SHIPPED") {
      await client.query(
        `UPDATE shipments SET carrier = $2, tracking_number = $3, shipped_at = NOW()
         WHERE order_id = $1`,
        [id, carrier.trim(), trackingNumber.trim()],
      );
    } else {
      await client.query("UPDATE shipments SET delivered_at = NOW() WHERE order_id = $1", [id]);
    }
    await client.query("UPDATE orders SET status = $1 WHERE id = $2", [status, id]);
    await client.query("COMMIT");
    const shipment = await pool.query(
      `SELECT order_id AS "orderId", carrier, tracking_number AS "trackingNumber",
       prepared_at AS "preparedAt", shipped_at AS "shippedAt", delivered_at AS "deliveredAt"
       FROM shipments WHERE order_id = $1`,
      [id],
    );
    res.json({ status, shipment: shipment.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
