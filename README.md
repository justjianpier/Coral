# Coral

Monorepositorio de la tienda textil Coral.

- `client/`: tienda React con Vite.
- `server/`: API Express y catálogo PostgreSQL.

## Desarrollo local

1. Instala PostgreSQL y crea una base de datos vacía llamada `coral`.
2. Sigue [`server/README.md`](server/README.md) para crear `server/.env`,
   instalar dependencias, preparar las tablas y arrancar la API en el puerto 8082.
3. En otra terminal, desde `client/`, ejecuta `npm install` y `npm run dev`.

Vite envía `/api` al backend local (`http://localhost:8082`); no se usa la
carpeta `/server` como URL. Para otro destino, configura `API_PROXY_TARGET`
en el entorno de Vite. Las consultas públicas de productos y categorías ya
pueden usar esta API. Las cuentas, compras y el panel administrativo del
frontend todavía requieren funciones de backend pendientes; la clave de
administración temporal **no debe incluirse en código del navegador**.

Este directorio es la raíz Git que debe contener tanto `client/` como `server/`.
