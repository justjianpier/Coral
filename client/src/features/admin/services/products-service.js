import { api } from "./api";

export const productsService = {
  getAll: () => api.get("/admin/products"),
  getOne: (id) => api.get(`/admin/products/${encodeURIComponent(id)}`),
  getOptions: () => api.get("/admin/catalog-options"),
  createColor: (name) => api.post("/admin/catalog-options/colors", { name }),
  createSize: (name) => api.post("/admin/catalog-options/sizes", { name }),
  create: (product) => api.post("/admin/products", product),
  update: (id, product) => api.put(`/admin/products/${encodeURIComponent(id)}`, product),
  updateStock: (productId, variantId, stock, reason, expectedStock) =>
    api.patch(`/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`,
      { stock, reason, expectedStock }),
  getAdjustments: (productId, variantId) =>
    api.get(`/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/adjustments`),
  updatePrice: (productId, variantId, price) =>
    api.patch(`/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/price`, { price }),
  updateVisibility: (id, isActive) =>
    api.patch(`/admin/products/${encodeURIComponent(id)}/visibility`, { isActive }),
};
