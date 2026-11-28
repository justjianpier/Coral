import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import { pool } from "./db/pool.js";
import { HttpError, positiveId } from "./validation.js";

const scrypt = promisify(scryptCallback);
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const CSRF_SECONDS = 2 * 60 * 60;
const cookieOptions = (req, maxAge) => ({
  httpOnly: true,
  sameSite: "lax",
  secure: req.secure,
  path: "/",
  maxAge: maxAge * 1000,
});
const hexHash = (token) => createHash("sha256").update(token).digest("hex");
const validEqual = (a, b) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${hash.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  if (!stored) return false;
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = await scrypt(password, salt, 64);
  return validEqual(actual.toString("hex"), expected);
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map((entry) => {
    const index = entry.indexOf("=");
    return index < 0 ? ["", ""] : [entry.slice(0, index).trim(), entry.slice(index + 1).trim()];
  }));
}

export function requireCsrf(req, _res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return next(new HttpError(503, "SESSION_SECRET is not configured."));
  const token = req.get("X-CSRF-TOKEN") || "";
  const cookie = cookies(req).coral_csrf || "";
  const [nonce, signature] = token.split(".");
  if (!nonce || !signature || !/^[a-f0-9]{64}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) {
    return next(new HttpError(403, "Invalid CSRF token."));
  }
  const expected = createHmac("sha256", secret).update(nonce).digest("hex");
  if (!validEqual(token, cookie) || !validEqual(signature, expected)) {
    return next(new HttpError(403, "Invalid CSRF token."));
  }
  next();
}

export async function requireUser(req, _res, next) {
  const token = cookies(req).coral_session;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return next(new HttpError(401, "Sign in required."));
  const result = await pool.query(
    `SELECT u.id, u.username, u.email, r.name AS role
     FROM sessions s JOIN users u ON u.id = s.user_id JOIN roles r ON r.id = u.role_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hexHash(token)],
  );
  if (!result.rowCount) return next(new HttpError(401, "Session expired."));
  req.user = result.rows[0];
  next();
}

export function requireRole(...roles) {
  return (req, _res, next) => roles.includes(req.user?.role)
    ? next() : next(new HttpError(403, "Permission denied."));
}

export const auth = Router();
auth.get("/csrf", (req, res) => {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new HttpError(503, "SESSION_SECRET is not configured.");
  const nonce = randomBytes(32).toString("hex");
  const token = `${nonce}.${createHmac("sha256", secret).update(nonce).digest("hex")}`;
  res.cookie("coral_csrf", token, cookieOptions(req, CSRF_SECONDS));
  res.json({ token });
});
auth.use(requireCsrf);

auth.post("/register", async (req, res) => {
  const { username, email, password } = req.body || {};
  if (typeof username !== "string" || !/^[\p{L}\p{N}_ -]{3,80}$/u.test(username.trim()) ||
      typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255 ||
      typeof password !== "string" || password.length < 8 || password.length > 72) {
    throw new HttpError(400, "Invalid username, email or password.");
  }
  const result = await pool.query(
    "INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, email",
    [username.trim(), email.trim().toLowerCase(), await hashPassword(password)],
  );
  res.status(201).json({ ...result.rows[0], role: "ROLE_USER" });
});

auth.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== "string" || typeof password !== "string") {
    throw new HttpError(400, "Email and password are required.");
  }
  const result = await pool.query(
    `SELECT u.id, u.username, u.email, u.password_hash, r.name AS role
     FROM users u JOIN roles r ON r.id = u.role_id WHERE LOWER(u.email) = LOWER($1)`,
    [email],
  );
  if (!result.rowCount || !(await verifyPassword(password, result.rows[0].password_hash))) {
    throw new HttpError(401, "Incorrect email or password.");
  }
  const token = randomBytes(32).toString("hex");
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '7 days')",
    [hexHash(token), result.rows[0].id],
  );
  res.cookie("coral_session", token, cookieOptions(req, SESSION_SECONDS));
  const { password_hash: _passwordHash, ...user } = result.rows[0];
  res.json(user);
});

auth.get("/me", requireUser, (req, res) => res.json(req.user));

auth.post("/logout", async (req, res) => {
  const token = cookies(req).coral_session;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hexHash(token)]);
  }
  res.clearCookie("coral_session", { path: "/", sameSite: "lax", secure: req.secure, httpOnly: true });
  res.status(204).end();
});

export const userAdmin = Router();
userAdmin.get("/", async (_req, res) => {
  const result = await pool.query(
    `SELECT u.id, u.username, u.email, u.role_id AS "roleId",
     r.name AS "roleName", u.created_at AS "createdAt"
     FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id`,
  );
  res.json(result.rows);
});
userAdmin.put("/:id/role", async (req, res) => {
  const id = positiveId(req.params.id);
  const roleId = positiveId(req.body?.roleId);
  if (id === req.user.id && roleId !== 1) {
    throw new HttpError(409, "You cannot remove your own admin role.");
  }
  const result = await pool.query(
    `UPDATE users SET role_id = $1 WHERE id = $2
     AND EXISTS (SELECT 1 FROM roles WHERE id = $1)
     RETURNING id, username, email, role_id AS "roleId"`,
    [roleId, id],
  );
  if (!result.rowCount) throw new HttpError(404, "User or role not found.");
  // A changed role takes effect on the next request, including existing sessions.
  res.json(result.rows[0]);
});
