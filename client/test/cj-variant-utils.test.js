import test from "node:test";
import assert from "node:assert/strict";
import { groupVisibleVariants, suggestedOption, variantGroup } from "../src/features/admin/components/cj-variant-utils.js";

const variants = [
  { vid: "brown-s", optionKey: "Brown-S", colorHint: "Brown", sizeHint: "S", sku: "CJ-1" },
  { vid: "brown-m", optionKey: "Brown-M", colorHint: "Brown", sizeHint: "M", sku: "CJ-2" },
  { vid: "black-m", optionKey: "Black-M", colorHint: "Black", sizeHint: "M", sku: "CJ-3" },
];

test("CJ names suggest existing catalog colors and sizes without selecting them", () => {
  assert.deepEqual(suggestedOption("colors", "Brown", [{ id: 4, name: "Marrón" }]),
    { id: 4, name: "Marrón" });
  assert.deepEqual(suggestedOption("colors", "Coffee", [{ id: 5, name: "Café" }]),
    { id: 5, name: "Café" });
  assert.deepEqual(suggestedOption("sizes", "One Size", [{ id: 6, name: "Única" }]),
    { id: 6, name: "Única" });
  assert.deepEqual(suggestedOption("colors", "Brown", []), { id: null, name: "Marrón" });
});

test("filtering and grouping do not change the selection, including hidden variants", () => {
  const selected = { "brown-s": { stock: 2 }, "black-m": { stock: 1 } };
  const groups = groupVisibleVariants(variants, "brown", false, selected);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, "Marrón");
  assert.deepEqual(groups[0].items.map((item) => item.vid), ["brown-s", "brown-m"]);
  assert.equal(groups[0].selectedCount, 1);
  assert.deepEqual(groupVisibleVariants(variants, "", true, selected)
    .flatMap((group) => group.items.map((variant) => variant.vid)), ["brown-s", "black-m"]);
  assert.equal(Object.keys(selected).length, 2);
  assert.equal(variantGroup({ optionKey: "Pattern-XL" }), "CJ option: Pattern");
});
