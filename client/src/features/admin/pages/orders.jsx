import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AdminPageHeader, AdminPanel } from "../components/admin-ui";
import { api } from "../services/api";
import {
  canSelectOrderStatus,
  nextDispatchStatus,
  orderStatuses,
} from "../../orders/order-utils";

export function Orders() {
  const [searchParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [selectedId, setSelectedId] = useState(Number(searchParams.get("order")) || null);
  const [detail, setDetail] = useState(null);
  const [shipment, setShipment] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState("");
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    try {
      setOrders(await api.get("/orders"));
      setError("");
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    api.get("/orders").then((data) => { if (active) setOrders(data); })
      .catch((err) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    Promise.all([api.get(`/orders/${selectedId}`), api.get(`/orders/${selectedId}/dispatch`)])
      .then(([order, dispatch]) => {
        if (active) {
          setDetail(order);
          setShipment(dispatch);
          setSelectedStatus(order.status);
        }
      }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [selectedId, orders]);

  async function changeStatus(event) {
    event.preventDefault();
    if (!detail || busy || selectedStatus !== nextDispatchStatus(detail.status)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const status = selectedStatus;
      const updated = await api.put(`/orders/${detail.id}/status`, {
        status, ...(status === "SHIPPED" ? { carrier: carrier.trim(), trackingNumber: trackingNumber.trim() } : {}),
      });
      setDetail((current) => ({ ...current, status: updated.status }));
      setShipment(updated.shipment);
      setSelectedStatus(updated.status);
      await load();
      setMessage(`Pedido #${detail.id}: ${orderStatuses[status]}.`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const filtered = filter === "ALL" ? orders : orders.filter((order) => order.status === filter);
  return (
    <div>
      <AdminPageHeader eyebrow="Despachos" title="Pedidos"
        description="Prepara pedidos solo después de aprobar el pago simulado. Registra transportista y seguimiento al enviarlos." />
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg bg-green-50 p-4 text-green-800">{message}</p>}
      <label className="mb-5 block max-w-xs text-sm font-semibold">Filtrar la lista de pedidos
        <select value={filter} onChange={(event) => setFilter(event.target.value)} className="mt-2 w-full rounded-xl border bg-white p-3">
          <option value="ALL">Todos</option>
          {Object.entries(orderStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.9fr)]">
        <AdminPanel className="divide-y divide-stone-200">
          {loading && <p className="p-5" role="status">Cargando pedidos...</p>}
          {!loading && !filtered.length && <p className="p-5">No hay pedidos en este estado.</p>}
          {filtered.map((order) => (
            <button key={order.id} type="button" onClick={() => {
              if (order.id === selectedId) return;
              setSelectedId(order.id);
              setDetail(null);
              setShipment(null);
              setSelectedStatus("");
              setCarrier("");
              setTrackingNumber("");
              setError("");
              setMessage("");
            }}
              className={`flex w-full flex-wrap items-center justify-between gap-3 p-5 text-left hover:bg-stone-50 ${selectedId === order.id ? "bg-orange-50" : ""}`}>
              <span><strong>#{order.id} · {order.username}</strong><span className="mt-1 block text-sm text-slate-600">{orderStatuses[order.status]} · {new Date(order.createdAt).toLocaleDateString("es-PE")}</span></span>
              <span className="font-bold">S/ {order.totalAmount.toFixed(2)}</span>
            </button>
          ))}
        </AdminPanel>
        {detail && <AdminPanel className="h-fit p-6">
          <h2 className="text-xl font-bold">Pedido #{detail.id}</h2>
          <p className="mt-2 text-sm">Cliente: {detail.username} · {orderStatuses[detail.status]}</p>
          <p className="mt-3 text-sm"><strong>Entrega:</strong> {detail.recipientName} · {detail.phone}<br />{detail.address}, {detail.city}, {detail.region}</p>
          <ul className="mt-4 list-inside list-disc text-sm">{detail.items.map((item) =>
            <li key={item.variantId}>{item.productName} · {item.size}/{item.color} × {item.quantity} — S/ {item.lineTotal.toFixed(2)}</li>)}
          </ul>
          <p className="mt-4 font-bold">Total S/ {detail.totalAmount.toFixed(2)}</p>
          {shipment?.carrier && <p className="mt-2 text-sm">Transportista: {shipment.carrier} · Seguimiento: {shipment.trackingNumber}</p>}
          <form onSubmit={changeStatus} className="mt-5 grid gap-3 border-t pt-5">
            <label className="grid gap-1 text-sm font-semibold">Cambiar estado del pedido
              <select value={selectedStatus || detail.status} onChange={(event) => setSelectedStatus(event.target.value)}
                disabled={!nextDispatchStatus(detail.status) || busy}
                className="rounded-lg border border-stone-300 bg-white p-3 disabled:bg-stone-100">
                {Object.entries(orderStatuses).map(([status, label]) => (
                  <option key={status} value={status} disabled={!canSelectOrderStatus(detail.status, status)}>
                    {label}{status === detail.status ? " (actual)" : status === nextDispatchStatus(detail.status) ? " (siguiente paso)" : " (no disponible)"}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs text-slate-600">El orden es: pago aprobado → preparando envío → enviado → entregado. No se pueden omitir etapas.</p>
            {selectedStatus === "SHIPPED" && detail.status === "PREPARED" && <>
                <label className="grid gap-1 text-sm font-semibold">Transportista
                  <input required maxLength={120} value={carrier} onChange={(event) => setCarrier(event.target.value)} className="rounded-lg border p-3" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">Código de seguimiento
                  <input required maxLength={120} value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} className="rounded-lg border p-3" />
                </label>
            </>}
            {nextDispatchStatus(detail.status) && (
              <button type="submit" disabled={busy || selectedStatus !== nextDispatchStatus(detail.status)}
                className="rounded-lg bg-[#e94727] p-3 font-bold text-white disabled:opacity-50">
                {busy ? "Guardando..." : `Guardar estado: ${orderStatuses[selectedStatus] || orderStatuses[detail.status]}`}
              </button>
            )}
            {detail.status === "PENDING" && <p className="text-sm text-amber-700">
              Primero <Link to="/admin/payments" className="font-bold underline">revisa la referencia de pago simulada</Link>. La aprobación cambiará el pedido a «Pago aprobado».
            </p>}
            {["DELIVERED", "CANCELLED", "EXPIRED"].includes(detail.status) && (
              <p className="text-sm text-slate-600">Este pedido ya no admite cambios de despacho.</p>
            )}
          </form>
        </AdminPanel>}
      </div>
    </div>
  );
}
