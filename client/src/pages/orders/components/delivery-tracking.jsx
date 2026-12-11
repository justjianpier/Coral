import {
  Check,
  CircleCheck,
  Clock3,
  CreditCard,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  Truck,
} from "lucide-react";
import { orderStatuses, trackingStageIndex } from "../../../features/orders/order-utils";

const dateFormatter = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value) {
  return value ? dateFormatter.format(new Date(value)) : null;
}

const stages = [
  { label: "Pedido realizado", Icon: Package, description: "Recibimos tu pedido." },
  { label: "Pago validado", Icon: CreditCard, description: "Se aprobó la referencia simulada." },
  { label: "En preparación", Icon: PackageCheck, description: "Preparamos tu paquete." },
  { label: "En camino", Icon: Truck, description: "Se registró el envío." },
  { label: "Entregado", Icon: CircleCheck, description: "El pedido llegó a su destino." },
];

export function DeliveryTracking({ order, payment, shipment }) {
  const currentIndex = trackingStageIndex(order.status);
  const stopped = order.status === "CANCELLED" || order.status === "EXPIRED";
  const dates = [
    order.createdAt,
    payment?.status === "APPROVED" ? payment.reviewedAt : null,
    shipment?.preparedAt,
    shipment?.shippedAt,
    shipment?.deliveredAt,
  ];

  const pendingPaymentMessage = payment?.status === "SUBMITTED"
    ? "Tu referencia ficticia está pendiente de revisión."
    : payment?.status === "REJECTED"
      ? "La referencia ficticia fue rechazada. Puedes enviar otra mientras el pedido siga pendiente."
      : "Envía una referencia ficticia de Yape o Plin para continuar.";

  return (
    <section aria-labelledby="delivery-title" className="relative overflow-hidden rounded-3xl border border-orange-100 bg-linear-to-br from-white via-[#fffaf7] to-orange-50/70 p-5 shadow-sm sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[#ff5331]/8 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#b7472b]">Tu pedido, paso a paso</p>
            <h2 id="delivery-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Entrega y seguimiento
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">
              Consulta el avance de tu pedido. Los estados se actualizan cuando el personal los registra.
            </p>
          </div>
          <span className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-bold ${
            stopped ? "bg-red-50 text-red-800" :
              order.status === "DELIVERED" ? "bg-emerald-100 text-emerald-800" :
                "bg-orange-100 text-[#9f3b22]"
          }`}>
            {stopped ? <Clock3 className="h-4 w-4" aria-hidden="true" /> :
              order.status === "DELIVERED" ? <CircleCheck className="h-4 w-4" aria-hidden="true" /> :
                <Truck className="h-4 w-4" aria-hidden="true" />}
            {orderStatuses[order.status] || order.status}
          </span>
        </div>

        {stopped && (
          <p role="status" className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800">
            {order.status === "CANCELLED"
              ? "Este pedido fue cancelado y ya no continuará a despacho."
              : "La reserva venció antes de aprobarse el pago simulado. Este pedido ya no continuará a despacho."}
          </p>
        )}

        <ol aria-label="Progreso de entrega" className="mt-8 grid gap-5 sm:grid-cols-5 sm:gap-2">
          {stages.map(({ label, Icon, description }, index) => {
            const complete = !stopped && index < currentIndex || stopped && index === 0;
            const active = !stopped && index === currentIndex;
            const upcoming = !complete && !active;
            const detail = index === 1 && active && order.status === "PENDING"
              ? pendingPaymentMessage : description;
            return (
              <li key={label} aria-current={active ? "step" : undefined}
                className="relative flex min-w-0 gap-4 sm:block sm:text-center">
                {index < stages.length - 1 && (
                  <span aria-hidden="true" className={`absolute left-[1.4375rem] top-12 bottom-[-1.25rem] w-0.5 sm:bottom-auto sm:left-[calc(50%+1.5rem)] sm:right-[calc(-50%+1.5rem)] sm:top-6 sm:h-0.5 sm:w-auto ${
                    complete && !stopped ? "bg-emerald-400" : "bg-stone-200"
                  }`} />
                )}
                <span className={`relative z-10 grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2 shadow-sm sm:mx-auto ${
                  complete ? "border-emerald-500 bg-emerald-500 text-white" :
                    active ? "border-[#e94727] bg-[#e94727] text-white ring-4 ring-orange-100" :
                      "border-stone-200 bg-white text-slate-400"
                }`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {complete && <Check className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full border border-white bg-emerald-600 p-0.5 text-white" aria-hidden="true" />}
                </span>
                <div className="min-w-0 pb-1 sm:mt-4 sm:px-1">
                  <p className={`text-sm font-bold leading-5 ${upcoming ? "text-slate-500" : "text-slate-900"}`}>{label}</p>
                  <p className="mt-1 text-xs font-semibold text-slate-600">
                    {complete ? "Completado" : active ? "En curso" : "Pendiente"}
                  </p>
                  {(dates[index] && (complete || active)) ? (
                    <time dateTime={dates[index]} className="mt-2 block text-xs leading-5 text-slate-600">
                      {formatDate(dates[index])}
                    </time>
                  ) : active ? (
                    <p className="mt-2 text-xs leading-5 text-slate-600">{detail}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-8 grid gap-4 border-t border-orange-100 pt-6 sm:grid-cols-2">
          <div className="rounded-2xl border border-stone-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-[#b7472b]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-bold text-slate-900">Destino de entrega</h3>
            </div>
            <address className="mt-3 not-italic text-sm leading-6 text-slate-600">
              <span className="font-semibold text-slate-900">{order.recipientName}</span><br />
              {order.address}<br />
              {order.city}, {order.region}
            </address>
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
              {order.phone}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-[#b7472b]">
              <Truck className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-bold text-slate-900">Datos del envío</h3>
            </div>
            {shipment?.carrier ? (
              <dl className="mt-3 space-y-3 text-sm">
                <div><dt className="text-slate-500">Transportista</dt><dd className="font-semibold text-slate-900">{shipment.carrier}</dd></div>
                <div><dt className="text-slate-500">Código de seguimiento</dt>
                  <dd className="break-all font-mono font-semibold text-slate-900">{shipment.trackingNumber}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {stopped ? "No se registró un envío para este pedido." :
                  shipment ? "Tu paquete está en preparación. Aquí aparecerán los datos del envío." :
                    "Aún no se registró un despacho para este pedido."}
              </p>
            )}
            <p className="mt-4 text-xs leading-5 text-slate-500">
              Este seguimiento es registrado por Coral; no es rastreo en vivo con el transportista.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
