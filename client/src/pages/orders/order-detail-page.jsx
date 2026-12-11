import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useAuth } from "../../features/auth/hooks/use-auth";
import { ordersService } from "../../features/orders/orders-service";
import { orderStatuses } from "../../features/orders/order-utils";
import { DeliveryTracking } from "./components/delivery-tracking";

export function OrderDetailPage() {
  const { id } = useParams();
  const { account, checking } = useAuth();
  const [order, setOrder] = useState(null);
  const [payment, setPayment] = useState(null);
  const [shipment, setShipment] = useState(null);
  const [method, setMethod] = useState("YAPE");
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (checking || !account) return undefined;
    let active = true;
    function refresh() {
      Promise.all([
        ordersService.one(id),
        ordersService.payment(id).catch((err) => {
          if (err.message === "No simulated payment was submitted.") return null;
          throw err;
        }),
        ordersService.dispatch(id),
      ]).then(([orderData, paymentData, shipmentData]) => {
        if (active) {
          setOrder(orderData);
          setPayment(paymentData);
          setShipment(shipmentData);
          setError("");
        }
      }).catch((err) => { if (active) setError(err.message); })
        .finally(() => { if (active) setLoading(false); });
    }
    refresh();
    const timer = window.setInterval(refresh, 20000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, checking, account]);

  if (checking) return <main className="mx-auto max-w-4xl p-8" role="status">Verificando sesión...</main>;
  if (!account) return <Navigate to="/login" state={{ from: `/orders/${id}` }} replace />;
  if (loading) return <main className="mx-auto max-w-4xl p-8" role="status">Cargando pedido...</main>;
  if (!order) return <main className="mx-auto max-w-4xl p-8" role="alert">{error || "Pedido no encontrado."}</main>;

  async function submitPayment(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      setPayment(await ordersService.submitPayment(id, { method, reference }));
      setNotice("Referencia ficticia enviada. Un gestor revisará esta simulación.");
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function cancel() {
    if (!window.confirm("¿Cancelar este pedido y liberar el stock reservado?")) return;
    setSaving(true);
    setError("");
    try { setOrder(await ordersService.cancel(id)); }
    catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  const canPay = order.status === "PENDING" && new Date(order.expiresAt) > new Date();
  return (
    <main className="mx-auto w-[92%] max-w-4xl space-y-6 py-10">
      <Link to="/account" className="text-sm font-bold text-[#e94727] underline">← Mi cuenta</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-3xl font-bold">Pedido #{order.id}</h1><p className="mt-2 text-slate-600">Estado: {orderStatuses[order.status] || order.status}</p></div>
        {canPay && <button type="button" disabled={saving} onClick={cancel} className="rounded-lg border border-red-200 p-3 text-sm font-bold text-red-700">Cancelar pedido</button>}
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-green-50 p-4 text-green-800">{notice}</p>}
      <section className="rounded-2xl border border-stone-200 p-6">
        <h2 className="text-xl font-semibold">Productos</h2>
        <ul className="mt-4 divide-y divide-stone-200">{order.items.map((item) => (
          <li key={item.variantId} className="flex justify-between gap-3 py-3 text-sm">
            <span>{item.productName} · {item.size} / {item.color} × {item.quantity}</span>
            <span>S/ {item.lineTotal.toFixed(2)}</span>
          </li>
        ))}</ul>
        <dl className="mt-4 grid gap-2 border-t pt-4 text-sm">
          <div className="flex justify-between"><dt>Valor de venta</dt><dd>S/ {order.subtotal.toFixed(2)}</dd></div>
          <div className="flex justify-between"><dt>IGV incluido (18%)</dt><dd>S/ {order.igvAmount.toFixed(2)}</dd></div>
          <div className="flex justify-between font-bold"><dt>Total</dt><dd>S/ {order.totalAmount.toFixed(2)}</dd></div>
        </dl>
      </section>
      <section className="rounded-2xl border border-stone-200 p-6">
        <h2 className="text-xl font-semibold">Pago simulado</h2>
        <p className="my-3 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          Demostración académica: NO envíes dinero, capturas reales ni datos bancarios. No hay cuentas receptoras ni pasarela de pago.
        </p>
        {payment && <p className="mb-4 text-sm">Referencia: {payment.reference} ({payment.method}) · {payment.status === "APPROVED" ? "Aprobada" : payment.status === "REJECTED" ? "Rechazada: puedes corregirla mientras el pedido esté pendiente" : "Pendiente de revisión"}</p>}
        {canPay && payment?.status !== "APPROVED" && (
          <form onSubmit={submitPayment} className="grid gap-4">
            <label className="grid gap-1 text-sm font-semibold">Billetera ficticia
              <select value={method} onChange={(event) => setMethod(event.target.value)} className="rounded-lg border p-3">
                <option value="YAPE">Yape (simulación)</option><option value="PLIN">Plin (simulación)</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">Código inventado (empieza con SIM-)
              <input required pattern="SIM-[A-Za-z0-9-]{3,40}" maxLength={44} placeholder="SIM-001"
                value={reference} onChange={(event) => setReference(event.target.value)} className="rounded-lg border p-3" />
            </label>
            <button disabled={saving} className="rounded-xl bg-[#e94727] p-3 font-bold text-white disabled:opacity-50">
              {saving ? "Enviando..." : "Enviar referencia ficticia"}
            </button>
          </form>
        )}
        {canPay && <p className="mt-3 text-xs text-slate-600">La reserva vence el {new Date(order.expiresAt).toLocaleString("es-PE")}.</p>}
      </section>
      <DeliveryTracking order={order} payment={payment} shipment={shipment} />
    </main>
  );
}
