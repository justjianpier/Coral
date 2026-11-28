export function normalizeOption(value) {
  return String(value || "").trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

const colorNames = {
  black: "Negro",
  white: "Blanco",
  blue: "Azul",
  red: "Rojo",
  beige: "Beige",
  brown: "Marrón",
  coffee: "Marrón",
  cafe: "Marrón",
  marron: "Marrón",
  "navy blue": "Azul marino",
  gray: "Gris",
  grey: "Gris",
  green: "Verde",
  yellow: "Amarillo",
  pink: "Rosa",
  purple: "Morado",
};

export function suggestedOption(kind, hint, options = []) {
  if (!hint) return null;
  const normalized = normalizeOption(hint);
  const name = kind === "colors"
    ? colorNames[normalized] || hint.trim()
    : ["one size", "free size", "one-size"].includes(normalized) ? "Única" : hint.trim();
  const match = options.find((option) => normalizeOption(option.name) === normalizeOption(name)) ||
    (kind === "colors" ? options.find((option) => {
      const canonical = colorNames[normalizeOption(option.name)] || option.name;
      return normalizeOption(canonical) === normalizeOption(name);
    }) : null);
  return { name: match?.name || name, id: match?.id || null };
}

export function variantGroup(variant) {
  if (variant.colorHint) return suggestedOption("colors", variant.colorHint)?.name || variant.colorHint;
  const firstOption = variant.optionKey?.split("-");
  return firstOption?.length > 1 && firstOption[0].trim()
    ? `CJ option: ${firstOption[0].trim()}`
    : "Other options";
}

export function groupVisibleVariants(variants, search, selectedOnly, selected) {
  const term = normalizeOption(search);
  const groups = new Map();
  for (const variant of variants) {
    if (selectedOnly && !selected[variant.vid]) continue;
    const group = variantGroup(variant);
    const searchable = normalizeOption([
      variant.optionKey, variant.sku, variant.colorHint, variant.sizeHint, group,
    ].join(" "));
    if (term && !searchable.includes(term)) continue;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(variant);
  }
  return [...groups].map(([name, items]) => ({
    name,
    items,
    selectedCount: items.filter((variant) => Boolean(selected[variant.vid])).length,
  }));
}
