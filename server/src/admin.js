import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "./db/pool.js";
import { requireRole, requireUser } from "./auth.js";
import { HttpError, positiveId } from "./validation.js";

export function adminAccess(req, res, next) {
  const expected = process.env.ADMIN_API_KEY;
  const supplied = req.get("X-Admin-Key");
  if (expected && expected !== "replace-with-a-long-random-secret" && supplied) {
    const a = createHash("sha256").update(supplied).digest();
    const b = createHash("sha256").update(expected).digest();
    if (timingSafeEqual(a, b)) return next();
  }
  // Session auth allows the browser admin panel to work without exposing a key.
  return requireUser(req, res, (error) => {
    if (error) return next(error);
    if (req.user.role === "ROLE_WAREHOUSE" &&
      ((req.method === "GET" && (
        /^\/products(?:\/\d+)?$/.test(req.path) ||
        /^\/products\/\d+\/variants\/\d+\/adjustments$/.test(req.path)
      )) ||
      (req.method === "PATCH" &&
        /^\/products\/\d+\/variants\/\d+\/stock$/.test(req.path)))) return next();
    return requireRole("ROLE_ADMIN")(req, res, next);
  });
}

export const categoriesAdmin = Router();
categoriesAdmin.use(requireUser, requireRole("ROLE_ADMIN"));

function validateCategory(body) {
  const { name, description = "" } = body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120 ||
      typeof description !== "string") throw new HttpError(400, "Invalid category name or description.");
  return { name: name.trim(), description: description.trim() };
}

categoriesAdmin.post("/", async (req, res) => {
  const { name, description } = validateCategory(req.body);
  const result = await pool.query(
    "INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING id, name, description",
    [name, description],
  );
  res.status(201).json(result.rows[0]);
});
categoriesAdmin.put("/:id", async (req, res) => {
  const id = positiveId(req.params.id);
  const { name, description } = validateCategory(req.body);
  const result = await pool.query(
    "UPDATE categories SET name = $1, description = $2 WHERE id = $3 RETURNING id, name, description",
    [name, description, id],
  );
  if (!result.rowCount) throw new HttpError(404, "Category not found.");
  res.json(result.rows[0]);
});
categoriesAdmin.delete("/:id", async (req, res) => {
  const id = positiveId(req.params.id);
  try {
    const result = await pool.query("DELETE FROM categories WHERE id = $1 RETURNING id", [id]);
    if (!result.rowCount) throw new HttpError(404, "Category not found.");
    res.status(204).end();
  } catch (error) {
    if (error.code === "23503") throw new HttpError(409, "Category has products and cannot be deleted.");
    throw error;
  }
});

export const statsAdmin = Router();
statsAdmin.use(requireUser, requireRole("ROLE_ADMIN"));
statsAdmin.get("/overview", async (_req, res) => {
  const [users, products, orders, revenue, recent] = await Promise.all([
    pool.query("SELECT COUNT(*)::int AS count FROM users"),
    pool.query("SELECT COUNT(*)::int AS count FROM products"),
    pool.query("SELECT COUNT(*)::int AS count FROM orders"),
    pool.query("SELECT COALESCE(SUM(total_amount), 0) AS total FROM orders WHERE status IN ('PAID','PREPARED','SHIPPED','DELIVERED')"),
    pool.query(`SELECT o.id, u.username, o.status, o.total_amount AS "totalAmount",
      o.created_at AS "createdAt" FROM orders o JOIN users u ON u.id = o.user_id
      ORDER BY o.created_at DESC LIMIT 5`),
  ]);
  res.json({
    totalUsers: users.rows[0].count, totalProducts: products.rows[0].count,
    totalOrders: orders.rows[0].count, totalRevenue: Number(revenue.rows[0].total),
    recentOrders: recent.rows.map((row) => ({ ...row, totalAmount: Number(row.totalAmount) })),
  });
});
