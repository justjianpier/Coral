import test from "node:test";
import assert from "node:assert/strict";
import { validateSimulation } from "../src/payments.js";

test("allows only fictitious Yape or Plin references", () => {
  assert.deepEqual(validateSimulation({ method: "YAPE", reference: " SIM-001 " }),
    { method: "YAPE", reference: "SIM-001" });
  assert.throws(() => validateSimulation({ method: "CARD", reference: "123" }));
  assert.throws(() => validateSimulation({ method: "PLIN", reference: "" }));
  assert.throws(() => validateSimulation({ method: "YAPE", reference: "987654321" }));
});
