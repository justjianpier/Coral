import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../services/api";
import { AdminPageHeader, AdminPanel } from "../components/admin-ui";

export function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [orders, setOrders] = useState({});
  const [filter, setFilter] = useState("SUBMITTED");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    try {
      const list = await api.get(`/admin/payments?status=${filter}`);
      setPayments(list);
      const details = await Promise.all(list.map((payment) => api.get(`/orders/${payment.orderId}`)));
      setOrders(Object.fromEntries(details.map((order) => [order.id, order])));
      setError("");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    let active = true;
    api.get(`/admin/payments?status=${filter}`).then(async (list) => {
      const details = await Promise.all(list.map((payment) => api.get(`/orders/${payment.orderId}`)));
      if (active) {
        setPayments(list);
        setOrders(Object.fromEntries(details.map((order) => [order.id, order])));
        setError("");
      }
    }).catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter]);

  async function review(payment, decision) {
    if (!window.confirm(`${decision === "APPROVE" ? "Aprobar" : "Rechazar"} la referencia ficticia ${payment.reference}?`)) return;
    setBusy(payment.id);
    setError("");
    setNotice("");
    try {
      await api.post(`/admin/payments/${payment.id}/review`, { decision });
      setNotice(`Simulación ${decision === "APPROVE" ? "aprobada" : "rechazada"}.`);
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(null); }
  }

  return (
    <div>
      <AdminPageHeader eyebrow="Simulación académica" title="Revisión de pagos"
        description="Solo referencias ficticias Yape/Plin. Aprobar no realiza ningún cobro ni verifica una transferencia real." />
      <label className="mb-5 block max-w-xs text-sm font-semibold">Estado
        <select value={filter} onChange={(event) => { setLoading(true); setFilter(event.target.value); }} className="mt-2 w-full rounded-xl border border-stone-200 bg-white p-3">
          <option value="SUBMITTED">Pendiente de revisión</option>
          <option value="APPROVED">Aprobado</option>
          <option value="REJECTED">Rechazado</option>
          <option value="ALL">Todos</option>
        </select>
      </label>
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
      <AdminPanel className="divide-y divide-stone-200">
        {loading && <p className="p-6" role="status">Cargando referencias...</p>}
        {!loading && !payments.length && <p className="p-6">No hay referencias en este estado.</p>}
        {!loading && payments.map((payment) => {
          const order = orders[payment.orderId];
          return (
            <article key={payment.id} className="grid gap-4 p-5 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <h2 className="font-bold">Pedido #{payment.orderId} · {payment.method} · {payment.reference}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Estado: {payment.status} · {order?.username || "Cliente"} · S/ {order?.totalAmount.toFixed(2) || "—"}
                </p>
                {order && <p className="mt-2 text-sm">Productos: {order.items.map((item) => `${item.productName} (${item.size}/${item.color}) × ${item.quantity}`).join(", ")}</p>}
                <Link to={`/admin/orders?order=${payment.orderId}`} className="mt-2 inline-block text-sm font-semibold text-[#e94727] underline">Ver pedido y entrega</Link>
              </div>
              {payment.status === "SUBMITTED" && (
                <div className="flex gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => review(payment, "APPROVE")}
                    className="rounded-lg bg-green-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Aprobar simulación</button>
                  <button type="button" disabled={busy !== null} onClick={() => review(payment, "REJECT")}
                    className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 disabled:opacity-50">Rechazar</button>
                </div>
              )}
            </article>
          );
        })}
      </AdminPanel>
    </div>
  );
}
