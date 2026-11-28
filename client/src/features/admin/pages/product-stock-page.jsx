import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { AdminPageHeader, AdminPanel, ErrorState } from "../components/admin-ui";
import { fieldStyles, primaryButtonStyles } from "../components/admin-styles";
import { productsService } from "../services/products-service";

export function ProductStockPage() {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [drafts, setDrafts] = useState({});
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
      })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  async function save(event, variantId) {
    event.preventDefault();
    const stock = Number(drafts[variantId]);
    if (!Number.isInteger(stock) || stock < 0 || stock > 2147483647) {
      setError("Enter a nonnegative whole number.");
      return;
    }
    setSavingId(variantId);
    setError("");
    setMessage("");
    try {
      const updated = await productsService.updateStock(id, variantId, stock);
      setProduct((current) => ({
        ...current,
        variants: current.variants.map((variant) => variant.id === variantId
          ? { ...variant, stock: updated.stock } : variant),
      }));
      setMessage("Local stock updated.");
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
      <AdminPageHeader eyebrow="Catalog · Inventory" title={product.name}
        description="These quantities are stored in Coral. CJ availability is not synchronized; enter only stock you have confirmed." />
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="mb-4 text-sm text-green-700">{message}</p>}
      <AdminPanel className="divide-y divide-stone-100">
        {product.variants.map((variant) => (
          <form key={variant.id} onSubmit={(event) => save(event, variant.id)}
            className="flex flex-wrap items-end justify-between gap-4 p-5">
            <div>
              <p className="font-bold text-slate-900">{variant.size} / {variant.color}</p>
              <p className="text-xs text-slate-500">SKU {variant.sku} · Current stock: {variant.stock}</p>
            </div>
            <label className="min-w-36 text-sm font-semibold text-slate-700">
              Local stock
              <input required type="number" min="0" max="2147483647" step="1"
                value={drafts[variant.id] ?? ""}
                onChange={(event) => setDrafts((current) => ({ ...current, [variant.id]: event.target.value }))}
                className={`${fieldStyles} mt-1`} />
            </label>
            <button type="submit" disabled={savingId !== null} className={primaryButtonStyles}>
              {savingId === variant.id ? "Saving..." : "Save stock"}
            </button>
          </form>
        ))}
      </AdminPanel>
    </div>
  );
}
