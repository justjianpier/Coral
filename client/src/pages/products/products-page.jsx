import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ProductCard } from "../../features/products/components/product-card";
import { useProducts } from "../../features/products/hooks/use-products";
import { ProductsSkeleton } from "../../features/products/skeletons/products-skeleton";
import { ErrorState } from "../../shared/components/error-state";

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const size = searchParams.get("size") || "";
  const color = searchParams.get("color") || "";
  const inStock = searchParams.get("inStock") === "true";
  const search = searchParams.get("search") || "";
  const category = searchParams.get("category") || "";
  const sort = searchParams.get("sort") || "";
  const query = new URLSearchParams();
  if (size) query.set("size", size);
  if (color) query.set("color", color);
  if (inStock) query.set("inStock", "true");
  if (search.trim()) query.set("search", search.trim());
  const { products, isLoading, error } = useProducts(query.toString());
  const [filters, setFilters] = useState({ sizes: [], colors: [] });
  const [filtersError, setFiltersError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/products/filters").then((response) => {
      if (!response.ok) throw new Error("No se pudieron cargar los filtros.");
      return response.json();
    }).then((data) => { if (active) setFilters(data); })
      .catch((err) => { if (active) setFiltersError(err.message); });
    return () => { active = false; };
  }, []);

  function change(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  }

  let visible = category ? products.filter((product) =>
    product.categoryName.toLowerCase() === category.toLowerCase()) : products;
  if (sort === "price-low") visible = [...visible].sort((a, b) => a.minPrice - b.minPrice);

  return (
    <main className="mx-auto w-[90%] max-w-7xl py-12">
      <h1 className="mb-6 text-3xl font-bold">{category || "Catálogo Coral"}</h1>
      <div className="mb-8 grid gap-4 rounded-2xl border border-stone-200 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm font-semibold">Talla
          <select value={size} onChange={(event) => change("size", event.target.value)} className="rounded-lg border p-3">
            <option value="">Todas</option>{filters.sizes.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Color
          <select value={color} onChange={(event) => change("color", event.target.value)} className="rounded-lg border p-3">
            <option value="">Todos</option>{filters.colors.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={inStock} onChange={(event) => change("inStock", event.target.checked ? "true" : "")} />
          Solo productos disponibles
        </label>
        <label className="grid gap-1 text-sm font-semibold">Ordenar
          <select value={sort} onChange={(event) => change("sort", event.target.value)} className="rounded-lg border p-3">
            <option value="">Más recientes</option><option value="price-low">Menor precio</option>
          </select>
        </label>
      </div>
      {search && <p className="mb-5">Resultados para <strong>{search}</strong></p>}
      {filtersError && <p className="mb-4 text-sm text-red-700" role="alert">{filtersError}</p>}
      {isLoading ? <ProductsSkeleton /> : error ? <ErrorState message={error} /> :
        visible.length ? <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((product) => <ProductCard key={product.id} product={product} />)}
        </div> : <p className="rounded-xl bg-stone-50 p-10 text-center">No encontramos productos con esos filtros. Prueba otros criterios.</p>}
    </main>
  );
}
