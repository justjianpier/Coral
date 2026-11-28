import { ArrowLeft, ArrowRight, Search, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AdminPageHeader, AdminPanel } from "../components/admin-ui";
import { fieldStyles, primaryButtonStyles, secondaryButtonStyles } from "../components/admin-styles";
import { CjVariantSelector } from "../components/cj-variant-selector";
import { useCategories } from "../hooks/use-categories";
import { productsService } from "../services/products-service";

export function CjImportPage() {
  const navigate = useNavigate();
  const { categories, error: categoriesError } = useCategories();
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState("");
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [product, setProduct] = useState(null);
  const [form, setForm] = useState({ name: "", description: "", basePrice: "", categoryId: "" });
  const [selected, setSelected] = useState({});

  useEffect(() => {
    let cancelled = false;
    productsService.getOptions()
      .then((data) => { if (!cancelled) setOptions(data); })
      .catch((requestError) => { if (!cancelled) setOptionsError(requestError.message); });
    return () => { cancelled = true; };
  }, []);

  async function search(term, nextPage = 1) {
    if (term.trim().length < 2) return;
    setLoading(true);
    setError("");
    setProduct(null);
    setResults(null);
    try {
      const data = await productsService.searchCj(term.trim(), nextPage);
      setResults(data.items);
      setTotalPages(data.totalPages);
      setQuery(term.trim());
      setPage(nextPage);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function choose(pid) {
    setBusy(true);
    setError("");
    setProduct(null);
    try {
      const data = await productsService.getCjProduct(pid);
      setProduct(data);
      setSelected({});
      setForm({ name: data.name.slice(0, 180), description: "", basePrice: "", categoryId: "" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleVariant(variant) {
    setSelected((current) => {
      const updated = { ...current };
      if (updated[variant.vid]) delete updated[variant.vid];
      else if (Object.keys(updated).length < 30) updated[variant.vid] = { vid: variant.vid, sizeId: "", colorId: "", stock: "0", price: "" };
      return updated;
    });
  }

  function updateVariant(vid, field, value) {
    setSelected((current) => current[vid]
      ? { ...current, [vid]: { ...current[vid], [field]: value } }
      : current);
  }

  function optionCreated(kind, option, vid) {
    setOptions((current) => ({
      ...current,
      [kind]: [...(current?.[kind] || []).filter((item) => item.id !== option.id), option]
        .sort((a, b) => a.name.localeCompare(b.name, "es")),
    }));
    updateVariant(vid, kind === "colors" ? "colorId" : "sizeId", String(option.id));
  }

  async function importProduct(event) {
    event.preventDefault();
    if (busy || !product) return;
    const publish = event.nativeEvent.submitter?.value === "publish";
    const variants = Object.values(selected);
    if (!variants.length) {
      setError("Select at least one CJ variant.");
      return;
    }
    if (variants.some((variant) => !variant.sizeId || !variant.colorId ||
      variant.stock === "" || !Number.isInteger(Number(variant.stock)) ||
      Number(variant.stock) < 0 || Number(variant.stock) > 2147483647)) {
      setError("Map a size and color and enter valid local stock for every selected variant, including hidden ones.");
      return;
    }
    if (variants.some((variant) => variant.price !== "" && (
      !Number.isFinite(Number(variant.price)) || Number(variant.price) <= 0 ||
      Number(variant.price) > 9999999999.99 ||
      Math.abs(Number(variant.price) * 100 - Math.round(Number(variant.price) * 100)) > 0.00001
    ))) {
      setError("Each optional variant price must be a positive amount in PEN with at most two decimals.");
      return;
    }
    const combinations = variants.map((variant) => `${variant.sizeId}:${variant.colorId}`);
    if (new Set(combinations).size !== combinations.length) {
      setError("Each imported variant must have a distinct size/color combination.");
      return;
    }
    if (publish) {
      const hasZeroStock = variants.some((variant) => Number(variant.stock) === 0);
      const warning = hasZeroStock
        ? "Some selected variants have zero local stock and will appear out of stock. "
        : "";
      if (!window.confirm(`${warning}Publish this product in the storefront now? Confirm the selling price and local stock first.`)) return;
    }
    setBusy(true);
    setError("");
    try {
      await productsService.importCj({
        pid: product.pid,
        ...form,
        isActive: publish,
        name: form.name.trim(),
        basePrice: Number(form.basePrice),
        categoryId: Number(form.categoryId),
        variants: variants.map(({ vid, sizeId, colorId, stock, price }) => ({
          vid, sizeId: Number(sizeId), colorId: Number(colorId), stock: Number(stock),
          price: price === "" ? null : Number(price),
        })),
      });
      navigate("/admin/products", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/admin/products" className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-[#e94727]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to products
      </Link>
      <AdminPageHeader eyebrow="Catalog · CJdropshipping" title="Import a product" description="Search CJ, review its images and variants, then set Coral's selling price and inventory." />

      <p className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-6 text-amber-900">
        CJ supplier prices are in USD. Set Coral's general selling price in soles (PEN, IGV included); optionally set a different selling price for each variant. Stock is entered manually and will not sync with CJ.
      </p>
      {categoriesError || optionsError || error ? <p role="alert" className="mb-6 rounded-xl bg-red-50 px-5 py-4 text-sm text-red-700">{categoriesError || optionsError || error}</p> : null}

      <AdminPanel className="p-5 sm:p-7">
        <form onSubmit={(event) => { event.preventDefault(); search(keyword); }} className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="cj-keyword" className="sr-only">Search CJ products</label>
          <input id="cj-keyword" value={keyword} onChange={(event) => setKeyword(event.target.value)} minLength={2} maxLength={100} required placeholder="Search in English, e.g. linen shirt" className={`${fieldStyles} flex-1`} />
          <button type="submit" disabled={loading || busy} className={primaryButtonStyles}><Search className="h-4 w-4" aria-hidden="true" /> {loading ? "Searching..." : "Search CJ"}</button>
        </form>
      </AdminPanel>

      {results ? (
        <section className="mt-6" aria-label="CJ search results">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-black text-slate-950">Results for “{query}”</h2>
            <span className="text-xs font-semibold text-slate-500">Page {page} of {totalPages}</span>
          </div>
          {results.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((item) => (
                <button key={item.pid} type="button" disabled={busy} onClick={() => choose(item.pid)} className="overflow-hidden rounded-2xl border border-stone-200 bg-white text-left transition hover:border-[#ff5331] hover:shadow-md disabled:opacity-60">
                  <div className="grid h-48 place-items-center bg-stone-50">{item.imageUrl?.startsWith("https://") ? <img src={item.imageUrl} alt="" className="h-full w-full object-contain" loading="lazy" /> : <ShoppingBag className="text-stone-300" aria-hidden="true" />}</div>
                  <div className="p-4"><h3 className="line-clamp-2 text-sm font-bold text-slate-900">{item.name}</h3><p className="mt-2 text-xs text-slate-500">CJ supplier price: ${item.supplierPrice} USD</p></div>
                </button>
              ))}
            </div>
          ) : <p className="rounded-2xl bg-white p-8 text-center text-slate-500">No products found. Try another search.</p>}
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" disabled={loading || page <= 1} onClick={() => search(query, page - 1)} className={secondaryButtonStyles}>Previous</button>
            <button type="button" disabled={loading || page >= totalPages} onClick={() => search(query, page + 1)} className={secondaryButtonStyles}>Next <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </section>
      ) : null}

      {product ? (
        <form onSubmit={importProduct} className="mt-8 space-y-6" aria-label="Review CJ product">
          <AdminPanel className="grid gap-6 p-5 sm:p-7 md:grid-cols-[12rem_1fr]">
            <img src={product.imageUrl} alt={product.name} className="h-52 w-full rounded-xl bg-stone-50 object-contain" />
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#e94727]">Selected from CJ</p>
              <h2 className="text-lg font-black text-slate-950">{product.name}</h2>
              <p className="text-sm text-slate-500">CJ supplier price: ${product.supplierPrice} USD. Confirm your own retail price, shipping costs and availability before publishing.</p>
              {product.alreadyImported ? <p className="text-sm font-bold text-red-700">Already imported to Coral.</p> : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-bold text-slate-700">Coral product name
                  <input required maxLength={180} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={`${fieldStyles} mt-2`} />
                </label>
                <label className="text-sm font-bold text-slate-700">Selling price (PEN, IGV included)
                  <input required type="number" min="0" step="0.01" value={form.basePrice} onChange={(event) => setForm({ ...form, basePrice: event.target.value })} className={`${fieldStyles} mt-2`} />
                </label>
                <label className="text-sm font-bold text-slate-700">Coral category
                  <select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} className={`${fieldStyles} mt-2`}>
                    <option value="">Select category</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-bold text-slate-700">Description (plain text)
                  <textarea rows={2} maxLength={4000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className={`${fieldStyles} mt-2 resize-y`} />
                </label>
              </div>
            </div>
          </AdminPanel>

          <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-lg">
            <span className="text-sm font-bold text-slate-700">{Object.keys(selected).length} of 30 variants selected</span>
            {error && <p role="alert" className="w-full text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-3">
            <button type="submit" name="visibility" value="draft" disabled={busy || !options || product.alreadyImported || !product.variants.length} className={secondaryButtonStyles}>
              {busy ? "Importing..." : "Import as draft"}
            </button>
            <button type="submit" name="visibility" value="publish" disabled={busy || !options || product.alreadyImported || !product.variants.length} className={primaryButtonStyles}>
              {busy ? "Importing..." : "Import and publish"}
            </button>
            </div>
          </div>
          <CjVariantSelector key={product.pid} product={product} selected={selected} options={options}
            onToggle={toggleVariant} onUpdate={updateVariant} onOptionCreated={optionCreated} disabled={busy} />
        </form>
      ) : null}
    </div>
  );
}
