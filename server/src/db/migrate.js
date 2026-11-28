import { readFile, readdir } from "node:fs/promises";
import { pool } from "./pool.js";

try {
  const sql = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  await pool.query(sql);
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  for (const name of (await readdir(new URL("./migrations/", import.meta.url))).filter((file) => file.endsWith(".sql")).sort()) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize concurrent migration runs.
      await client.query("SELECT pg_advisory_xact_lock(47501234)");
      const applied = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
      if (!applied.rowCount) {
        await client.query(await readFile(new URL(`./migrations/${name}`, import.meta.url), "utf8"));
        await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [name]);
        console.log(`Applied ${name}`);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  console.log("Database schema ready.");
} catch (error) {
  console.error("Migration failed:", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
