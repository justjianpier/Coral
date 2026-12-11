import { Router } from "express";
import { pool } from "./db/pool.js";
import { requireRole, requireUser } from "./auth.js";
import { HttpError, positiveId } from "./validation.js";

const money = (cents) => (cents / 100).toFixed(2);
const fromMoney = (price) => Math.round(Number(price) * 100);

export function totalsFromCents(totalCents) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 1 || totalCents > 999999999999) {
    throw new HttpError(400, "Order total is too large.");
  }
  // Listed prices include the 18% IGV. Round once for the entire order.
  const subtotalCents = Math.round(totalCents * 100 / 118);
  return {
    subtotal: money(subtotalCents),
    igvAmount: money(totalCents - subtotalCents),
    totalAmount: money(totalCents),
  };
}

function validateCheckout(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.items) ||
      !body.items.length || body.items.length > 50) throw new HttpError(400, "Provide 1–50 order items.");
  const delivery = {};
  for (const [field, max] of Object.entries({ recipientName: 120, phone: 30, address: 500, city: 120, region: 120 })) {
    const value = body[field];
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
      throw new HttpError(400, `${field} is required (up to ${max} characters).`);
    }
    delivery[field] = value.trim();
  }
  const seen = new Set();
  const items = body.items.map((item) => {
    const variantId = positiveId(item?.variantId);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 5 || seen.has(variantId)) {
      throw new HttpError(400, "Quantity must be 1–5 and variants must be unique.");
    }
    seen.add(variantId);
    return { variantId, quantity: item.quantity };
  }).sort((a, b) => a.variantId - b.variantId);
  return { items, ...delivery };
}

const orderColumns = `SELECT o.id, o.user_id AS "userId", u.username,
  o.status, o.recipient_name AS "recipientName", o.phone, o.address, o.city, o.region,
  o.subtotal, o.igv_amount AS "igvAmount", o.total_amount AS "totalAmount",
  o.created_at AS "createdAt", o.expires_at AS "expiresAt"
  FROM orders o JOIN users u ON u.id = o.user_id`;

const formatOrder = (row) => ({
  ...row, subtotal: Number(row.subtotal), igvAmount: Number(row.igvAmount),
  totalAmount: Number(row.totalAmount),
});

export async function getOrder(id, user) {
  const result = await pool.query(`${orderColumns} WHERE o.id = $1`, [id]);
  if (!result.rowCount || (result.rows[0].userId !== user.id &&
    !["ROLE_ADMIN", "ROLE_MANAGER", "ROLE_WAREHOUSE"].includes(user.role))) {
    throw new HttpError(404, "Order not found.");
  }
  const items = await pool.query(
    `SELECT variant_id AS "variantId", product_name AS "productName", size, color, sku,
      quantity, unit_price AS "unitPrice", line_total AS "lineTotal"
     FROM order_items WHERE order_id = $1 ORDER BY id`,
    [id],
  );
  return {
    ...formatOrder(result.rows[0]),
    items: items.rows.map((item) => ({
      ...item, unitPrice: Number(item.unitPrice), lineTotal: Number(item.lineTotal),
    })),
  };
}

export const orders = Router();
orders.use(requireUser);

orders.post("/", async (req, res) => {
  const checkout = validateCheckout(req.body);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lines = [];
    let totalCents = 0;
    for (const item of checkout.items) {
      const result = await client.query(
        `SELECT v.id, v.stock, v.sku, p.name,
                COALESCE(v.price, p.base_price) AS "unitPrice", s.name AS size, c.name AS color
         FROM product_variants v JOIN products p ON p.id = v.product_id
         JOIN sizes s ON s.id = v.size_id JOIN colors c ON c.id = v.color_id
         WHERE v.id = $1 AND p.is_active = TRUE FOR UPDATE OF v`,
        [item.variantId],
      );
      if (!result.rowCount || result.rows[0].stock < item.quantity) {
        throw new HttpError(409, `Variant ${item.variantId} is unavailable or has insufficient stock.`);
      }
      const variant = result.rows[0];
      const unitCents = fromMoney(variant.unitPrice);
      totalCents += unitCents * item.quantity;
      lines.push({ ...item, ...variant, unitCents });
    }
    const totals = totalsFromCents(totalCents);
    const result = await client.query(
      `INSERT INTO orders (user_id, recipient_name, phone, address, city, region,
       subtotal, igv_amount, total_amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [req.user.id, checkout.recipientName, checkout.phone, checkout.address,
        checkout.city, checkout.region, totals.subtotal, totals.igvAmount, totals.totalAmount],
    );
    const orderId = result.rows[0].id;
    for (const line of lines) {
      await client.query("UPDATE product_variants SET stock = stock - $1 WHERE id = $2",
        [line.quantity, line.variantId]);
      await client.query(
        `INSERT INTO order_items (order_id, variant_id, product_name, size, color, sku,
         quantity, unit_price, line_total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [orderId, line.variantId, line.name, line.size, line.color, line.sku,
          line.quantity, money(line.unitCents), money(line.unitCents * line.quantity)],
      );
    }
    await client.query("COMMIT");
    res.status(201).json(await getOrder(orderId, req.user));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

orders.get("/mine", async (req, res) => {
  const result = await pool.query(`${orderColumns} WHERE o.user_id = $1 ORDER BY o.created_at DESC`, [req.user.id]);
  res.json(result.rows.map(formatOrder));
});
orders.get("/", requireRole("ROLE_ADMIN", "ROLE_MANAGER", "ROLE_WAREHOUSE"), async (_req, res) => {
  const result = await pool.query(`${orderColumns} ORDER BY o.created_at DESC`);
  res.json(result.rows.map(formatOrder));
});
orders.get("/:id", async (req, res) => res.json(await getOrder(positiveId(req.params.id), req.user)));

export async function releaseReservation(client, id, nextStatus) {
  const order = await client.query("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [id]);
  if (!order.rowCount) throw new HttpError(404, "Order not found.");
  if (order.rows[0].status !== "PENDING") {
    throw new HttpError(409, "Only pending orders can release reserved stock.");
  }
  const items = await client.query("SELECT variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY variant_id", [id]);
  for (const item of items.rows) {
    await client.query("UPDATE product_variants SET stock = stock + $1 WHERE id = $2", [item.quantity, item.variant_id]);
  }
  // Remove cancelled/expired simulations from the staff's pending review queue.
  await client.query(
    "UPDATE payments SET status = 'REJECTED' WHERE order_id = $1 AND status = 'SUBMITTED'",
    [id],
  );
  await client.query("UPDATE orders SET status = $1 WHERE id = $2", [nextStatus, id]);
}

orders.post("/:id/cancel", async (req, res) => {
  const id = positiveId(req.params.id);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const owner = await client.query("SELECT user_id FROM orders WHERE id = $1 FOR UPDATE", [id]);
    if (!owner.rowCount || (owner.rows[0].user_id !== req.user.id &&
      !["ROLE_ADMIN", "ROLE_MANAGER"].includes(req.user.role))) throw new HttpError(404, "Order not found.");
    await releaseReservation(client, id, "CANCELLED");
    await client.query("COMMIT");
    res.json(await getOrder(id, req.user));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

export async function expireOrders() {
  // One transaction per order; row locks prevent double restocking on cancellation.
  const pending = await pool.query("SELECT id FROM orders WHERE status = 'PENDING' AND expires_at <= NOW() ORDER BY id LIMIT 100");
  for (const { id } of pending.rows) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const stillDue = await client.query(
        "SELECT id FROM orders WHERE id = $1 AND status = 'PENDING' AND expires_at <= NOW() FOR UPDATE",
        [id],
      );
      if (stillDue.rowCount) await releaseReservation(client, id, "EXPIRED");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
