import { Router } from "express";
import { pool } from "./db/pool.js";
import { requireRole, requireUser } from "./auth.js";
import { HttpError, positiveId } from "./validation.js";

export function validateSimulation(body) {
  if (!body || !["YAPE", "PLIN"].includes(body.method) ||
      typeof body.reference !== "string" || !body.reference.trim() ||
      !/^SIM-[A-Z0-9-]{3,40}$/i.test(body.reference.trim())) {
    throw new HttpError(400, "Choose YAPE or PLIN and provide a fictitious reference starting with SIM-.");
  }
  return { method: body.method, reference: body.reference.trim().toUpperCase() };
}

const paymentColumns = `SELECT id, order_id AS "orderId", method, reference, status,
  submitted_at AS "submittedAt", reviewed_by AS "reviewedBy", reviewed_at AS "reviewedAt" FROM payments`;

export const payments = Router();
payments.use(requireUser);

payments.post("/:id/payment", async (req, res) => {
  const id = positiveId(req.params.id);
  const input = validateSimulation(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const order = await client.query("SELECT user_id, status, expires_at FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!order.rowCount || order.rows[0].user_id !== req.user.id) throw new HttpError(404, "Order not found.");
    if (order.rows[0].status !== "PENDING" || new Date(order.rows[0].expires_at) <= new Date()) {
      throw new HttpError(409, "Order is not pending or its reservation has expired.");
    }
    const result = await client.query(
      `INSERT INTO payments (order_id, method, reference) VALUES ($1, $2, $3)
       ON CONFLICT (order_id) DO UPDATE SET method = EXCLUDED.method,
       reference = EXCLUDED.reference, status = 'SUBMITTED', submitted_at = NOW(),
       reviewed_by = NULL, reviewed_at = NULL
       RETURNING id`,
      [id, input.method, input.reference],
    );
    await client.query("COMMIT");
    const payment = await pool.query(`${paymentColumns} WHERE id = $1`, [result.rows[0].id]);
    res.status(201).json(payment.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

payments.get("/:id/payment", async (req, res) => {
  const id = positiveId(req.params.id);
  const order = await pool.query("SELECT user_id FROM orders WHERE id = $1", [id]);
  if (!order.rowCount || (order.rows[0].user_id !== req.user.id &&
    !["ROLE_ADMIN", "ROLE_MANAGER"].includes(req.user.role))) throw new HttpError(404, "Order not found.");
  const result = await pool.query(`${paymentColumns} WHERE order_id = $1`, [id]);
  if (!result.rowCount) throw new HttpError(404, "No simulated payment was submitted.");
  res.json(result.rows[0]);
});

export const adminPayments = Router();
adminPayments.use(requireUser, requireRole("ROLE_ADMIN", "ROLE_MANAGER"));

adminPayments.get("/", async (req, res) => {
  const status = req.query.status || "SUBMITTED";
  if (!["SUBMITTED", "APPROVED", "REJECTED", "ALL"].includes(status)) {
    throw new HttpError(400, "Invalid payment status.");
  }
  const result = await pool.query(
    `${paymentColumns} ${status === "ALL" ? "" : "WHERE status = $1"} ORDER BY submitted_at DESC`,
    status === "ALL" ? [] : [status],
  );
  res.json(result.rows);
});

adminPayments.post("/:id/review", async (req, res) => {
  const id = positiveId(req.params.id);
  const decision = req.body?.decision;
  if (!["APPROVE", "REJECT"].includes(decision)) throw new HttpError(400, "Choose APPROVE or REJECT.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const reference = await client.query("SELECT order_id FROM payments WHERE id = $1", [id]);
    if (!reference.rowCount) throw new HttpError(404, "Payment not found.");
    // Lock order before payment, matching the submit/cancel/expiry lock order.
    const order = await client.query(
      "SELECT status, expires_at FROM orders WHERE id = $1 FOR UPDATE",
      [reference.rows[0].order_id],
    );
    const payment = await client.query("SELECT status FROM payments WHERE id = $1 FOR UPDATE", [id]);
    if (!order.rowCount || order.rows[0].status !== "PENDING" ||
        new Date(order.rows[0].expires_at) <= new Date() ||
        payment.rows[0].status !== "SUBMITTED") {
      throw new HttpError(409, "Payment cannot be reviewed in its current state.");
    }
    const newStatus = decision === "APPROVE" ? "APPROVED" : "REJECTED";
    await client.query(
      "UPDATE payments SET status = $1, reviewed_by = $2, reviewed_at = NOW() WHERE id = $3",
      [newStatus, req.user.id, id],
    );
    if (newStatus === "APPROVED") {
      await client.query("UPDATE orders SET status = 'PAID' WHERE id = $1", [reference.rows[0].order_id]);
    }
    await client.query("COMMIT");
    const result = await pool.query(`${paymentColumns} WHERE id = $1`, [id]);
    res.json(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
