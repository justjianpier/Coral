import { api } from "../../shared/api";

export const ordersService = {
  create: (details) => api.post("/orders", details),
  mine: () => api.get("/orders/mine"),
  one: (id) => api.get(`/orders/${encodeURIComponent(id)}`),
  cancel: (id) => api.post(`/orders/${encodeURIComponent(id)}/cancel`, {}),
  submitPayment: (id, payment) => api.post(`/orders/${encodeURIComponent(id)}/payment`, payment),
  payment: (id) => api.get(`/orders/${encodeURIComponent(id)}/payment`),
  dispatch: (id) => api.get(`/orders/${encodeURIComponent(id)}/dispatch`),
};
