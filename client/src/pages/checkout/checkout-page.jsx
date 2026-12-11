import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { useAuth } from "../../features/auth/hooks/use-auth";
import { useCart } from "../../features/cart/hooks/use-cart";
import { ordersService } from "../../features/orders/orders-service";
import { breakdown } from "../../features/orders/order-utils";

const fields = [
  ["recipientName", "Nombre del destinatario", 120],
  ["phone", "Teléfono", 30],
  ["address", "Dirección de entrega", 500],
  ["city", "Ciudad", 120],
  ["region", "Departamento", 120],
];

export function CheckoutPage() {
  const { account, checking } = useAuth();
  const { cart, cartTotal, clearCart } = useCart();
  const navigate = useNavigate();
  const [details, setDetails] = useState({ recipientName: "", phone: "", address: "", city: "", region: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const totals = breakdown(cartTotal);

  if (checking) return <main className="mx-auto max-w-4xl p-8" role="status">Verificando sesión...</main>;
  if (!account) return <Navigate to="/login" state={{ from: "/checkout" }} replace />;
  if (!cart.length) return <main className="mx-auto max-w-4xl p-8"><p>Tu carrito está vacío.</p><Link className="underline" to="/cart">Volver al carrito</Link></main>;

  async function confirm(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const order = await ordersService.create({
        ...details,
        items: cart.map(({ id, quantity }) => ({ variantId: id, quantity })),
      });
      clearCart();
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (requestError) {
      // Keep the cart intact on stock conflicts or server errors.
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto w-[92%] max-w-5xl py-10">
      <Link to="/cart" className="text-sm font-bold text-[#e94727] underline">← Revisar carrito</Link>
      <h1 className="my-6 text-3xl font-bold">Confirmar compra</h1>
      <p className="mb-6 text-slate-600">Los precios y el stock se comprobarán de nuevo al confirmar. Ningún pago real se realizará aquí.</p>
      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <form id="checkout-form" onSubmit={confirm} className="grid gap-5 rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-xl font-semibold">Datos para la entrega</h2>
          {fields.map(([key, label, maxLength]) => (
            <label key={key} className="grid gap-1 text-sm font-semibold">
              {label}
              <input required maxLength={maxLength} autoComplete={key === "recipientName" ? "name" : key === "phone" ? "tel" : key === "address" ? "street-address" : "address-level1"}
                value={details[key]} onChange={(event) => setDetails({ ...details, [key]: event.target.value })}
                className="rounded-lg border border-stone-300 p-3 font-normal" />
            </label>
          ))}
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error} Revisa tu carrito si cambió el stock.</p>}
        </form>
        <aside className="h-fit rounded-2xl border border-stone-200 bg-white p-6 lg:sticky lg:top-32">
          <h2 className="text-xl font-semibold">Resumen del pedido</h2>
          <ul className="my-5 space-y-2 text-sm">
            {cart.map((item) => <li key={item.id} className="flex justify-between gap-3"><span>{item.title} × {item.quantity}</span><span>S/ {(item.price * item.quantity).toFixed(2)}</span></li>)}
          </ul>
          <dl className="space-y-2 border-t border-stone-200 pt-4 text-sm">
            <div className="flex justify-between"><dt>Valor de venta</dt><dd>S/ {totals.subtotal.toFixed(2)}</dd></div>
            <div className="flex justify-between"><dt>IGV incluido (18%)</dt><dd>S/ {totals.igv.toFixed(2)}</dd></div>
            <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>S/ {totals.total.toFixed(2)}</dd></div>
          </dl>
          <button form="checkout-form" type="submit" disabled={saving}
            className="mt-6 w-full rounded-xl bg-[#e94727] p-3 font-bold text-white disabled:opacity-50">
            {saving ? "Confirmando..." : "Confirmar y reservar stock"}
          </button>
          <p className="mt-3 text-xs text-slate-600">Reserva durante 24 horas. Después podrás registrar una referencia de pago ficticia.</p>
        </aside>
      </div>
    </main>
  );
}
