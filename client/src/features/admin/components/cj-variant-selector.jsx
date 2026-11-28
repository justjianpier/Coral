import { useMemo, useState } from "react";
import { fieldStyles, secondaryButtonStyles } from "./admin-styles";
import { groupVisibleVariants, suggestedOption } from "./cj-variant-utils";
import { productsService } from "../services/products-service";

export function CjVariantSelector({ product, selected, options, onToggle, onUpdate, onOptionCreated, disabled }) {
  const [search, setSearch] = useState("");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [openGroups, setOpenGroups] = useState({});
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const groups = useMemo(() => groupVisibleVariants(product.variants, search, selectedOnly, selected),
    [product.variants, search, selectedOnly, selected]);
  const visibleCount = groups.reduce((total, group) => total + group.items.length, 0);
  const selectedCount = Object.keys(selected).length;

  function showEditor(variant, kind) {
    const hint = kind === "colors" ? variant.colorHint : variant.sizeHint;
    setEditor({ vid: variant.vid, kind, name: suggestedOption(kind, hint, options?.[kind])?.name || "" });
    setError("");
  }

  async function createOption() {
    if (!editor || saving || disabled) return;
    const name = editor.name.trim();
    if (!name) {
      setError("Enter a name for the new catalog option.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const option = editor.kind === "colors"
        ? await productsService.createColor(name)
        : await productsService.createSize(name);
      onOptionCreated(editor.kind, option, editor.vid);
      setEditor(null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-7" aria-label="CJ variants">
      <h2 className="text-lg font-black text-slate-950">Choose variants</h2>
      <p className="mt-1 text-sm text-slate-500">
        Choose up to 30. Map each CJ option to Coral&apos;s size and color. Enter only stock you have confirmed.
        Suggestions are not selected automatically.
      </p>
      <div className="mt-5 flex flex-wrap items-end gap-4">
        <label className="min-w-48 flex-1 text-sm font-bold text-slate-700">
          Filter by color, size or CJ SKU
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder="e.g. brown, M, CJ SKU" className={`${fieldStyles} mt-2`} />
        </label>
        <label className="flex min-h-12 items-center gap-2 text-sm font-bold text-slate-700">
          <input type="checkbox" checked={selectedOnly} onChange={(event) => setSelectedOnly(event.target.checked)}
            className="h-4 w-4 accent-[#ff5331]" />
          Show selected only
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <span>Showing {visibleCount} of {product.variants.length} · {selectedCount} selected</span>
        <div className="flex gap-4">
          <button type="button" onClick={() => setOpenGroups(Object.fromEntries(groups.map(({ name }) => [name, true])))}
            className="font-semibold text-[#e94727] hover:underline">Expand all</button>
          <button type="button" onClick={() => setOpenGroups(Object.fromEntries(groups.map(({ name }) => [name, false])))}
            className="font-semibold text-[#e94727] hover:underline">Collapse all</button>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 space-y-3">
        {groups.map((group) => {
          const isOpen = openGroups[group.name] ??
            (Boolean(search.trim()) || selectedOnly || product.variants.length <= 12);
          return (
            <div key={group.name} className="overflow-hidden rounded-xl border border-stone-200">
              <button type="button" aria-expanded={isOpen}
                onClick={() => setOpenGroups((current) => ({ ...current, [group.name]: !isOpen }))}
                className="flex w-full items-center justify-between gap-3 bg-stone-50 px-4 py-3 text-left font-bold text-slate-900">
                <span>{group.name} <span className="font-normal text-slate-500">({group.items.length} · {group.selectedCount} selected)</span></span>
                <span aria-hidden="true">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && <div className="max-h-[32rem] space-y-2 overflow-y-auto p-3">
                {group.items.map((variant) => {
                  const chosen = selected[variant.vid];
                  const color = suggestedOption("colors", variant.colorHint, options?.colors);
                  const size = suggestedOption("sizes", variant.sizeHint, options?.sizes);
                  return (
                    <div key={variant.vid} className="rounded-xl border border-stone-200 bg-white p-4">
                      <label className="flex cursor-pointer items-start gap-3 text-sm font-bold text-slate-900">
                        <input type="checkbox" checked={Boolean(chosen)} disabled={disabled || (!chosen && selectedCount >= 30)}
                          onChange={() => onToggle(variant)} className="mt-1 h-4 w-4 accent-[#ff5331]" />
                        <span>{variant.optionKey || variant.sku}
                          <span className="mt-1 block text-xs font-normal text-slate-500">SKU {variant.sku} · CJ ${variant.supplierPrice}</span>
                        </span>
                      </label>
                      {chosen && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <label className="text-xs font-bold text-slate-700">Coral size
                            <select value={chosen.sizeId} disabled={disabled}
                              onChange={(event) => onUpdate(variant.vid, "sizeId", event.target.value)}
                              className={`${fieldStyles} mt-1`}>
                              <option value="">Select size</option>
                              {options?.sizes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                          </label>
                          {size && <Suggestion suggestion={size} kind="size" disabled={disabled}
                            onUse={() => onUpdate(variant.vid, "sizeId", String(size.id))} />}
                          <button type="button" disabled={disabled} onClick={() => showEditor(variant, "sizes")}
                            className="mt-2 text-xs font-semibold text-[#e94727] hover:underline">Add size</button>
                        </div>
                        <div>
                          <label className="text-xs font-bold text-slate-700">Coral color
                            <select value={chosen.colorId} disabled={disabled}
                              onChange={(event) => onUpdate(variant.vid, "colorId", event.target.value)}
                              className={`${fieldStyles} mt-1`}>
                              <option value="">Select color</option>
                              {options?.colors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                          </label>
                          {color && <Suggestion suggestion={color} kind="color" disabled={disabled}
                            onUse={() => onUpdate(variant.vid, "colorId", String(color.id))} />}
                          <button type="button" disabled={disabled} onClick={() => showEditor(variant, "colors")}
                            className="mt-2 text-xs font-semibold text-[#e94727] hover:underline">Add color</button>
                        </div>
                        <label className="text-xs font-bold text-slate-700">Confirmed stock
                          <input type="number" min="0" max="2147483647" step="1" disabled={disabled}
                            value={chosen.stock} onChange={(event) => onUpdate(variant.vid, "stock", event.target.value)}
                            className={`${fieldStyles} mt-1`} />
                        </label>
                        <label className="text-xs font-bold text-slate-700">Selling price (PEN, optional)
                          <input type="number" min="0.01" max="9999999999.99" step="0.01" disabled={disabled}
                            value={chosen.price ?? ""} onChange={(event) => onUpdate(variant.vid, "price", event.target.value)}
                            placeholder="Use general price" className={`${fieldStyles} mt-1`} />
                        </label>
                        {editor?.vid === variant.vid && <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 sm:col-span-2 lg:col-span-4">
                          <label className="text-xs font-bold text-slate-700">
                            New {editor.kind === "colors" ? "color" : "size"} (review before saving)
                            <input type="text" maxLength={editor.kind === "colors" ? 80 : 30} value={editor.name}
                              onChange={(event) => setEditor((current) => ({ ...current, name: event.target.value }))}
                              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); createOption(); } }}
                              className={`${fieldStyles} mt-1`} />
                          </label>
                          <div className="mt-2 flex gap-3">
                            <button type="button" disabled={saving || disabled} onClick={createOption}
                              className={secondaryButtonStyles}>{saving ? "Saving..." : "Save and select"}</button>
                            <button type="button" disabled={saving} onClick={() => setEditor(null)}
                              className="text-sm font-semibold text-slate-600 hover:underline">Cancel</button>
                          </div>
                        </div>}
                      </div>}
                    </div>
                  );
                })}
              </div>}
            </div>
          );
        })}
        {!groups.length && <p className="rounded-xl bg-stone-50 p-5 text-sm text-slate-600">
          {product.variants.length ? "No variants match these filters. Clear the search or turn off 'Show selected only'." : "CJ provided no variants for this product."}
        </p>}
      </div>
    </section>
  );
}

function Suggestion({ suggestion, kind, disabled, onUse }) {
  return <p className="mt-2 text-xs text-slate-500">
    CJ suggests {kind}: {suggestion.name}{" "}
    {suggestion.id && <button type="button" disabled={disabled} onClick={onUse}
      className="font-semibold text-[#e94727] hover:underline">Use {suggestion.name}</button>}
  </p>;
}
