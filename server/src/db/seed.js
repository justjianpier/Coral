import { pool } from "./pool.js";

const client = await pool.connect();
try {
  await client.query("BEGIN");
  for (const name of ["Mujer", "Hombre", "Unisex", "Accesorios", "Hogar"]) {
    await client.query("INSERT INTO categories (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  }
  for (const name of ["XS", "S", "M", "L", "XL", "Única"]) {
    await client.query("INSERT INTO sizes (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  }
  for (const name of ["Negro", "Blanco", "Azul", "Rojo", "Beige"]) {
    await client.query("INSERT INTO colors (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  }
  await client.query("INSERT INTO brands (name) VALUES ('Coral') ON CONFLICT (name) DO NOTHING");
  await client.query("COMMIT");
  console.log("Catalog options ready. No demo products were created.");
} catch (error) {
  await client.query("ROLLBACK");
  console.error("Seed failed:", error);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
