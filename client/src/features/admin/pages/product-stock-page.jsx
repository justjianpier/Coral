import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { AdminPageHeader, AdminPanel, ErrorState } from "../components/admin-ui";
import { fieldStyles, primaryButtonStyles } from "../components/admin-styles";
import { productsService } from "../services/products-service";
import { useAuth } from "../../auth/hooks/use-auth";

export function ProductStockPage() {
  const { id } = useParams();
  const { account } = useAuth();
  const [product, setProduct] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [priceDrafts, setPriceDrafts] = useState({});
  const [reasons, setReasons] = useState({});
  const [history, setHistory] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    productsService.getOne(id)
      .then((data) => {
        if (cancelled) return;
        setProduct(data);
        setDrafts(Object.fromEntries(data.variants.map((variant) => [variant.id, String(variant.stock)])));
        setPriceDrafts(Object.fromEntries(data.variants.map((variant) => [
          variant.id, variant.price == null ? "" : String(variant.price),
        ])));
        Promise.all(data.variants.map((variant) =>
          productsService.getAdjustments(id, variant.id).then((adjustments) => [variant.id, adjustments]),
        )).then((entries) => { if (!cancelled) setHistory(Object.fromEntries(entries)); })
          .catch((requestError) => { if (!cancelled) setError(requestError.message); });
      })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  async function save(event, variantId) {
    event.preventDefault();
    const stock = Number(drafts[variantId]);
    const reason = reasons[variantId]?.trim() || "";
    if (!Number.isInteger(stock) || stock < 0 || stock > 2147483647) {
      setError("Enter a nonnegative whole number.");
      return;
    }
    if (!reason || reason.length > 500) {
      setError("Describe el motivo del ajuste (hasta 500 caracteres).");
      return;
    }
    setSavingId(`${variantId}:stock`);
    setError("");
    setMessage("");
    try {
      const previous = product.variants.find((variant) => variant.id === variantId).stock;
      const updated = await productsService.updateStock(id, variantId, stock, reason, previous);
      setReasons((current) => ({ ...current, [variantId]: "" }));
      setHistory((current) => ({
        ...current, [variantId]: [
          { id: Date.now(), previousStock: previous, newStock: stock, reason,
            adjustedBy: "Tú", createdAt: new Date().toISOString() },
          ...(current[variantId] || []),
        ],
      }));
      setProduct((current) => ({
        ...current,
        variants: current.variants.map((variant) => variant.id === variantId
          ? { ...variant, stock: updated.stock } : variant),
      }));
      setMessage("Stock ajustado con motivo registrado.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  }

  async function savePrice(event, variantId) {
    event.preventDefault();
    const input = priceDrafts[variantId] ?? "";
    const price = input === "" ? null : Number(input);
    if (price !== null && (!Number.isFinite(price) || price <= 0 ||
      price > 9999999999.99 || Math.abs(price * 100 - Math.round(price * 100)) > 0.00001)) {
      setError("Enter a positive price in PEN with at most two decimals, or leave it blank to use the general price.");
      return;
    }
    setSavingId(`${variantId}:price`);
    setError("");
    setMessage("");
    try {
      const updated = await productsService.updatePrice(id, variantId, price);
      setProduct((current) => ({
        ...current,
        variants: current.variants.map((variant) => variant.id === variantId
          ? { ...variant, price: updated.price, effectivePrice: updated.price ?? current.basePrice }
          : variant),
      }));
      setMessage(updated.price == null ? "General price restored for this variant." : "Variant price updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  }

  if (loading) return <p className="p-6 text-slate-500">Loading product...</p>;
  if (!product) return <ErrorState error={error || "Product not found."} />;

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/admin/products" className="mb-5 inline-block text-sm font-bold text-[#e94727] hover:underline">← Back to products</Link>
      <AdminPageHeader eyebrow="Catalog · Variants" title={product.name}
        description={`Manage local stock and optional selling prices in PEN (IGV included). General price: S/ ${product.basePrice.toFixed(2)}.`} />
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mb-4 text-sm text-green-700">{message}</p>}
      <AdminPanel className="divide-y divide-stone-100">
        {product.variants.map((variant) => (
          <div key={variant.id} className="space-y-4 p-5">
            <div>
              <p className="font-bold text-slate-900">{variant.size} / {variant.color}</p>
              <p className="text-xs text-slate-500">SKU {variant.sku} · Current stock: {variant.stock} · Selling price: S/ {variant.effectivePrice.toFixed(2)}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <form onSubmit={(event) => save(event, variant.id)} className="flex flex-wrap items-end gap-3">
                <label className="min-w-36 flex-1 text-sm font-semibold text-slate-700">
                  Local stock
                  <input required type="number" min="0" max="2147483647" step="1"
                    value={drafts[variant.id] ?? ""}
                    onChange={(event) => setDrafts((current) => ({ ...current, [variant.id]: event.target.value }))}
                    className={`${fieldStyles} mt-1`} />
                </label>
                <label className="min-w-44 flex-1 text-sm font-semibold text-slate-700">
                  Motivo del ajuste
                  <input required maxLength={500} value={reasons[variant.id] ?? ""}
                    onChange={(event) => setReasons((current) => ({ ...current, [variant.id]: event.target.value }))}
                    placeholder="Ej.: conteo físico" className={`${fieldStyles} mt-1`} />
                </label>
                <button type="submit" disabled={savingId !== null} className={primaryButtonStyles}>
                  {savingId === `${variant.id}:stock` ? "Saving..." : "Save stock"}
                </button>
              </form>
              {account?.role === "ROLE_ADMIN" && <form onSubmit={(event) => savePrice(event, variant.id)} className="flex flex-wrap items-end gap-3">
                <label className="min-w-44 flex-1 text-sm font-semibold text-slate-700">
                  Variant price (PEN, optional)
                  <input type="number" min="0.01" max="9999999999.99" step="0.01"
                    value={priceDrafts[variant.id] ?? ""}
                    onChange={(event) => setPriceDrafts((current) => ({ ...current, [variant.id]: event.target.value }))}
                    placeholder="Use general price"
                    className={`${fieldStyles} mt-1`} />
                </label>
                <button type="submit" disabled={savingId !== null} className={primaryButtonStyles}>
                  {savingId === `${variant.id}:price` ? "Saving..." : "Save price"}
                </button>
              </form>}
            </div>
            {(history[variant.id]?.length > 0) && (
              <details className="text-sm text-slate-600">
                <summary className="cursor-pointer font-semibold">Historial de ajustes</summary>
                <ul className="mt-2 space-y-1">
                  {history[variant.id].map((adjustment) => (
                    <li key={adjustment.id}>{new Date(adjustment.createdAt).toLocaleString("es-PE")} · {adjustment.previousStock} → {adjustment.newStock} · {adjustment.reason} ({adjustment.adjustedBy || "Usuario retirado"})</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
      </AdminPanel>
    </div>
  );
}
