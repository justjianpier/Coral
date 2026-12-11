import { Package, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import {
  AdminBadge,
  AdminPageHeader,
  AdminPanel,
  EmptyState,
  ErrorState,
} from "../components/admin-ui";
import { primaryButtonStyles } from "../components/admin-styles";
import { useProducts } from "../hooks/use-products";
import { productsService } from "../services/products-service";

const SKELETONS = Array.from({ length: 5 }, (_, index) => index);

export function Products() {
  const { products, loading, error, updateProduct } = useProducts();
  const [pendingId, setPendingId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");

  async function toggleVisibility(product) {
    const nextActive = !product.isActive;
    const warning = nextActive && product.totalStock === 0
      ? "This product has zero local stock and will appear out of stock. "
      : "";
    const action = nextActive ? "Publish" : "Hide";
    if (!window.confirm(`${warning}${action} "${product.name}" ${nextActive ? "in" : "from"} the storefront?`)) return;
    setPendingId(product.id);
    setActionError("");
    setMessage("");
    try {
      const updated = await productsService.updateVisibility(product.id, nextActive);
      updateProduct(product.id, { isActive: updated.isActive });
      setMessage(`"${product.name}" ${updated.isActive ? "published" : "hidden"} successfully.`);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setPendingId(null);
    }
  }

  if (error) return <ErrorState error={error} />;

  return (
    <div>
      <AdminPageHeader
        eyebrow="Catalog"
        title="Products"
        description="Add products and manage local stock and selling prices for each variant."
        actions={<div className="flex flex-wrap gap-3">
          <Link to="/admin/products/new" className={primaryButtonStyles}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add product
          </Link>
        </div>}
      />

      {actionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{actionError}</p>}
      {message && <p role="status" className="mb-4 rounded-xl bg-green-50 p-4 text-sm text-green-700">{message}</p>}

      <AdminPanel>
        <div className="flex items-center justify-between border-b border-stone-200/80 px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff0eb] text-[#e94727]">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-black text-slate-900">Product library</h2>
              <p className="text-xs text-slate-400">{products.length} items total</p>
            </div>
          </div>
        </div>

        {loading ? (
          <ProductSkeletons />
        ) : products.length > 0 ? (
          <>
            <div className="divide-y divide-stone-100 md:hidden">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} pending={pendingId !== null} onToggle={() => toggleVisibility(product)} />
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[52rem] text-left">
                <thead className="bg-stone-50/80">
                  <tr className="text-[0.66rem] font-black uppercase tracking-[0.14em] text-slate-400">
                    <th className="px-6 py-4">ID</th>
                    <th className="px-6 py-4">Product</th>
                    <th className="px-6 py-4">General price</th>
                    <th className="px-6 py-4">Category</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4">Editar / variantes</th>
                    <th className="px-6 py-4">Visibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {products.map((product) => (
                    <tr key={product.id} className="transition-colors hover:bg-[#fffaf7]">
                      <td className="px-6 py-4 text-xs font-bold text-slate-400">#{product.id}</td>
                      <td className="max-w-[18rem] px-6 py-4 text-sm font-black text-slate-900">
                        <span className="block truncate">{product.name}</span>
                      </td>
                      <td className="px-6 py-4 text-sm font-black text-slate-900">S/ {product.basePrice?.toFixed(2)}</td>
                      <td className="px-6 py-4 text-sm font-semibold text-slate-500">{product.categoryName || "Uncategorized"}</td>
                      <td className="px-6 py-4">
                        <AdminBadge value={product.isActive ? "ACTIVE" : "INACTIVE"} label={product.isActive ? "Active" : "Inactive"} />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-3">
                          <Link to={`/admin/products/${product.id}/edit`} className="font-bold text-[#e94727] hover:underline">Editar</Link>
                          <Link to={`/admin/products/${product.id}/stock`} className="font-bold text-[#e94727] hover:underline">Stock / precios</Link>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <button type="button" disabled={pendingId !== null} onClick={() => toggleVisibility(product)}
                          className="font-bold text-[#e94727] hover:underline disabled:cursor-not-allowed disabled:opacity-50">
                          {pendingId === product.id ? "Saving..." : product.isActive ? "Hide" : "Publish"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState title="No products yet" description="Add your first product to begin building the catalog." />
        )}
      </AdminPanel>

    </div>
  );
}

function ProductCard({ product, pending, onToggle }) {
  return (
    <article className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-400">#{product.id}</p>
          <h2 className="mt-1 truncate font-black text-slate-950">{product.name}</h2>
          <p className="mt-1 text-sm font-semibold text-slate-500">{product.categoryName || "Uncategorized"}</p>
        </div>
        <AdminBadge value={product.isActive ? "ACTIVE" : "INACTIVE"} label={product.isActive ? "Active" : "Inactive"} />
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4">
        <p className="text-lg font-black text-slate-950"><span className="block text-xs font-semibold text-slate-500">General price</span>S/ {product.basePrice?.toFixed(2)}</p>
        <Link to={`/admin/products/${product.id}/edit`} className="text-sm font-bold text-[#e94727] hover:underline">Editar</Link>
        <Link to={`/admin/products/${product.id}/stock`} className="text-sm font-bold text-[#e94727] hover:underline">Stock / precios</Link>
        <button type="button" disabled={pending} onClick={onToggle}
          className="text-sm font-bold text-[#e94727] hover:underline disabled:cursor-not-allowed disabled:opacity-50">
          {product.isActive ? "Hide" : "Publish"}
        </button>
      </div>
    </article>
  );
}

function ProductSkeletons() {
  return (
    <div className="divide-y divide-stone-100 px-5 sm:px-7">
      {SKELETONS.map((item) => (
        <div key={item} className="flex animate-pulse items-center gap-4 py-5">
          <div className="h-10 w-10 rounded-xl bg-stone-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-40 max-w-full rounded bg-stone-100" />
            <div className="h-3 w-24 rounded bg-stone-100" />
          </div>
          <div className="h-8 w-16 rounded-xl bg-stone-100" />
        </div>
      ))}
    </div>
  );
}
