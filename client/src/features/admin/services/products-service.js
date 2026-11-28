import { api } from "./api";

export const productsService = {
  getAll: () => api.get("/admin/products"),
  getOne: (id) => api.get(`/admin/products/${encodeURIComponent(id)}`),
  getOptions: () => api.get("/admin/catalog-options"),
  createColor: (name) => api.post("/admin/catalog-options/colors", { name }),
  createSize: (name) => api.post("/admin/catalog-options/sizes", { name }),
  create: (product) => api.post("/admin/products", product),
  updateStock: (productId, variantId, stock) =>
    api.patch(`/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`, { stock }),
  updatePrice: (productId, variantId, price) =>
    api.patch(`/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/price`, { price }),
  updateVisibility: (id, isActive) =>
    api.patch(`/admin/products/${encodeURIComponent(id)}/visibility`, { isActive }),
  searchCj: (keyword, page) => api.get(`/admin/cj/search?${new URLSearchParams({ keyword, page })}`),
  getCjProduct: (pid) => api.get(`/admin/cj/product?${new URLSearchParams({ pid })}`),
  importCj: (product) => api.post("/admin/cj/import", product),
};
