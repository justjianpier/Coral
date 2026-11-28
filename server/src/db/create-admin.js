import "dotenv/config";
import { pool } from "./pool.js";
import { hashPassword } from "../auth.js";

const { ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
try {
  if (!ADMIN_EMAIL || !ADMIN_USERNAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error("Set ADMIN_EMAIL, ADMIN_USERNAME and ADMIN_PASSWORD (at least 12 characters) in your environment.");
  }
  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash, role_id)
     VALUES ($1, $2, $3, 1) ON CONFLICT DO NOTHING RETURNING id`,
    [ADMIN_USERNAME, ADMIN_EMAIL.toLowerCase(), await hashPassword(ADMIN_PASSWORD)],
  );
  if (!result.rowCount) throw new Error("An account with this username or email already exists; no role was changed.");
  console.log(`Created admin account ${ADMIN_EMAIL}. Remove the password from your environment after use.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
