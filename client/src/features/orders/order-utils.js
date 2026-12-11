// All storefront prices include IGV. Round once for the whole order, like the API.
export function breakdown(total) {
  const totalCents = Math.round(total * 100);
  const subtotalCents = Math.round(totalCents * 100 / 118);
  return {
    subtotal: subtotalCents / 100,
    igv: (totalCents - subtotalCents) / 100,
    total: totalCents / 100,
  };
}

export const orderStatuses = {
  PENDING: "Pendiente de pago",
  PAID: "Pago aprobado",
  PREPARED: "Preparando envío",
  SHIPPED: "Enviado",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
  EXPIRED: "Reserva vencida",
};

const dispatchTransitions = {
  PAID: "PREPARED",
  PREPARED: "SHIPPED",
  SHIPPED: "DELIVERED",
};

export function nextDispatchStatus(current) {
  return dispatchTransitions[current] ?? null;
}

export function canSelectOrderStatus(current, desired) {
  return desired === current || desired === nextDispatchStatus(current);
}

const trackingStages = {
  PENDING: 1,
  PAID: 2,
  PREPARED: 3,
  SHIPPED: 4,
  DELIVERED: 5,
};

export function trackingStageIndex(status) {
  return trackingStages[status] ?? -1;
}
