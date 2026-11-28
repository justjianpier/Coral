import express from "express";
import { auth, requireCsrf, requireUser, requireRole, userAdmin } from "./auth.js";
import { adminAccess, categoriesAdmin, statsAdmin } from "./admin.js";
import { pool } from "./db/pool.js";
import { adminProducts, productVisibility, publicProducts } from "./products.js";
import { HttpError } from "./validation.js";
import { orders } from "./orders.js";
import { payments, adminPayments } from "./payments.js";
import { dispatch } from "./dispatch.js";
import { openapi, swaggerUi } from "./docs.js";
import { cj } from "./cj.js";
import { catalogOptions } from "./catalog-options.js";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.get("/api/openapi.json", (_req, res) => res.json(openapi));
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapi, {
  swaggerOptions: { withCredentials: true },
}));
app.use("/api/auth", auth);
app.use(requireCsrf);
app.use("/api/users", requireUser, requireRole("ROLE_ADMIN"), userAdmin);
app.use("/api/admin/cj", requireUser, requireRole("ROLE_ADMIN"), cj);
app.use("/api/admin/catalog-options", catalogOptions);
app.use("/api/admin/products", productVisibility);
app.use("/api/stats", statsAdmin);

app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok" });
});

app.get("/api/categories", async (_req, res) => {
  const result = await pool.query(
    "SELECT id, name, description FROM categories ORDER BY id",
  );
  res.json(result.rows);
});
app.use("/api/categories", categoriesAdmin);

app.use("/api/products", publicProducts);
app.use("/api/orders", orders);
app.use("/api/orders", payments);
app.use("/api/orders", dispatch);
app.use("/api/admin/payments", adminPayments);

// Temporary server-side protection until the user/session module is built.
// Never put this key in Vite variables or browser requests.
app.use("/api/admin", adminAccess, adminProducts);

app.use((_req, _res, next) => next(new HttpError(404, "Route not found.")));

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return res.status(400).json({ message: "Invalid JSON." });
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body too large." });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ message: error.message });
  }
  if (error.code === "23505")
    return res.status(409).json({ message: "Duplicate name, SKU or variant." });
  if (["23503", "23514", "22003", "22001"].includes(error.code)) {
    return res
      .status(400)
      .json({ message: "Invalid catalog value or reference." });
  }
  console.error(error);
  res.status(500).json({ message: "Internal server error." });
});
