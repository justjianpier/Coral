import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AdminPageHeader, AdminPanel } from "../components/admin-ui";
import { productsService } from "../services/products-service";

export function InventoryPage() {
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    productsService.getAll().then((data) => { if (active) setProducts(data); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);
  return (
    <div>
      <AdminPageHeader title="Inventario" description="Ajusta existencias con un motivo para cada talla y color." />
      {error && <p role="alert" className="mb-4 text-red-700">{error}</p>}
      <AdminPanel className="divide-y divide-stone-200">
        {products.map((product) => (
          <div key={product.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
            <span className="font-semibold">{product.name} · {product.totalStock} unidades</span>
            <Link to={`/admin/products/${product.id}/stock`} className="text-sm font-bold text-[#e94727] underline">Gestionar stock</Link>
          </div>
        ))}
      </AdminPanel>
    </div>
  );
}
