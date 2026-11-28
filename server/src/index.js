import { app } from "./app.js";
import { pool } from "./db/pool.js";
import { expireOrders } from "./orders.js";

const port = Number(process.env.PORT || 8082);
if (
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535 ||
  !process.env.DATABASE_URL
) {
  console.error("Set a valid PORT and DATABASE_URL in server/.env.");
  process.exit(1);
}

const server = app.listen(port, () =>
  console.log(`Coral API listening on http://localhost:${port}`),
);
const expiryTimer = setInterval(() => {
  expireOrders().catch((error) => console.error("Order expiry failed:", error));
}, 60_000);
expiryTimer.unref();
expireOrders().catch((error) => console.error("Order expiry failed:", error));

async function shutdown() {
  clearInterval(expiryTimer);
  server.close(async () => {
    await pool.end();
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
