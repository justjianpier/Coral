import { Router } from "express";
import { requireRole, requireUser } from "./auth.js";
import { pool } from "./db/pool.js";
import { HttpError } from "./validation.js";

export const catalogOptions = Router();

export function normalizeOptionName(name) {
  return name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

catalogOptions.post("/:kind", requireUser, requireRole("ROLE_ADMIN"), async (req, res) => {
  const kind = req.params.kind;
  if (kind !== "colors" && kind !== "sizes") {
    throw new HttpError(404, "Catalog option not found.");
  }
  const name = req.body?.name;
  const maxLength = kind === "colors" ? 80 : 30;
  if (typeof name !== "string" || !name.trim() || name.trim().length > maxLength ||
      /[\p{C}]/u.test(name.trim())) {
    throw new HttpError(400, `Name must contain 1–${maxLength} visible characters.`);
  }
  const cleanName = name.trim();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize option creation so concurrent requests cannot add duplicates
    // differing only by case or accents without changing existing data.
    await client.query("SELECT pg_advisory_xact_lock(47501235)");
    const existing = await client.query(`SELECT id, name FROM ${kind}`);
    const match = existing.rows.find((row) =>
      normalizeOptionName(row.name) === normalizeOptionName(cleanName));
    if (match) {
      await client.query("COMMIT");
      return res.json(match);
    }
    const result = await client.query(
      `INSERT INTO ${kind} (name) VALUES ($1) RETURNING id, name`,
      [cleanName],
    );
    await client.query("COMMIT");
    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
