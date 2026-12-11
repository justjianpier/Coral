async function request(endpoint, options = {}) {
  const method = options.method ?? "GET";
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (!["GET", "HEAD"].includes(method)) {
    const response = await fetch("/api/auth/csrf");
    if (!response.ok) throw new Error("No se pudo verificar la sesión. Inténtalo nuevamente.");
    headers["X-CSRF-TOKEN"] = (await response.json()).token;
  }
  const response = await fetch(`/api${endpoint}`, { ...options, headers });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `La solicitud falló (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

export const api = {
  get: (endpoint) => request(endpoint),
  post: (endpoint, body) => request(endpoint, { method: "POST", body: JSON.stringify(body) }),
  put: (endpoint, body) => request(endpoint, { method: "PUT", body: JSON.stringify(body) }),
  patch: (endpoint, body) => request(endpoint, { method: "PATCH", body: JSON.stringify(body) }),
  delete: (endpoint) => request(endpoint, { method: "DELETE" }),
};
