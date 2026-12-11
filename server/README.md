# Coral — API e-commerce

Backend Express y PostgreSQL para catálogo, cuentas, pedidos, inventario,
pagos simulados y despacho. `basePrice` es el **precio final en soles, con
IGV incluido**; el nombre del campo conserva el contrato existente del
cliente React. La simulación no emite comprobantes tributarios oficiales.

## Inicio local

Requiere Node.js 20+ y PostgreSQL. Crea una base de datos vacía llamada `coral`
con tus herramientas habituales y, desde `server/`:

```sh
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

En Windows PowerShell, usa `Copy-Item .env.example .env` en vez de `cp`.
Edita `.env` con tus credenciales de PostgreSQL y un `SESSION_SECRET` largo
y privado. `ADMIN_API_KEY` es opcional para herramientas de confianza; no la
expongas en el frontend. `db:seed` agrega categorías, tallas, colores y la marca
Coral; no inserta productos ficticios. Los comandos de migración y seed son
repetibles. Pruebas: `npm test`.

### Catálogo administrado localmente

Crea productos desde `/admin/products/new`. El stock y los precios de venta
por variante se gestionan en Coral. Puedes ocultar o publicar productos
existentes desde `/admin/products` sin cambiar su stock. Las tallas y colores
se administran como opciones reutilizables y evitan duplicados equivalentes.

Para actualizar una instalación anterior, ejecuta `npm run db:migrate`: se
eliminan los identificadores del proveedor anterior sin borrar productos,
variantes ni pedidos. Revisa las imágenes externas de productos ya existentes
si quieres alojarlas bajo tu propio control.

### Autenticación

Configura `SESSION_SECRET` (al menos 32 caracteres aleatorios). Para crear la
primera cuenta administrativa, después de ejecutar la migración, define
`ADMIN_EMAIL`, `ADMIN_USERNAME` y `ADMIN_PASSWORD` (mínimo 12 caracteres)
como variables de entorno, ejecuta `npm run admin:create` y retira la
contraseña del entorno después. El comando no altera cuentas existentes.

`GET /api/auth/csrf` devuelve `{ token }` y establece una cookie. Para
`POST`, `PUT`, `PATCH` y `DELETE` envía ese token en `X-CSRF-TOKEN` junto
con las cookies de la sesión. `POST /api/auth/register` crea clientes;
`POST /api/auth/login` acepta `email` y `password` (JSON o formulario)
y establece una cookie HttpOnly; `GET /api/auth/me` verifica la sesión;
`POST /api/auth/logout` la cierra. Las sesiones caducan en siete días.
Solo el administrador puede consultar `/api/users` o cambiar roles con
`PUT /api/users/:id/role`. El panel de React ya utiliza estas rutas de auth.

### Pedidos

`POST /api/orders` requiere sesión y CSRF. Recibe
`{ "items": [{ "variantId": 1, "quantity": 2 }], "recipientName": "...",
"phone": "...", "address": "...", "city": "...", "region": "..." }`.
El servidor obtiene el precio del catálogo, desglosa el IGV 18% incluido
y reserva stock en una transacción con bloqueo de variantes. Cada artículo
guarda una copia de la talla, color, precio y SKU originales.
`GET /api/orders/mine` y `GET /api/orders/:id` permiten seguimiento;
`GET /api/orders` requiere personal autorizado.
`POST /api/orders/:id/cancel` devuelve stock solo mientras esté pendiente.
Las reservas pendientes expiran a las 24 horas y el servidor comprueba
vencimientos cada minuto.

### Pagos simulados

`POST /api/orders/:id/payment` recibe `{ "method": "YAPE", "reference":
"SIM-001" }` (`PLIN` también es válido) y solo registra una referencia
**ficticia**; no cobra ni comprueba transferencias reales. El cliente puede
consultar `GET /api/orders/:id/payment`. Personal con rol ADMIN/MANAGER puede
listar `GET /api/admin/payments?status=SUBMITTED` y aprobar/rechazar mediante
`POST /api/admin/payments/:id/review` con `{ "decision": "APPROVE" }` o
`REJECT`. Solo los pagos aprobados pasan el pedido a `PAID`. Si se rechaza,
el cliente puede corregir y reenviar la referencia antes de que venza la
reserva. La referencia debe comenzar por `SIM-` y contener únicamente letras,
números y guiones. No envíes datos reales de pago ni comprobantes sensibles.

### Despacho

El personal ADMIN/MANAGER/WAREHOUSE actualiza
`PUT /api/orders/:id/status` con `{ "status": "PREPARED" }`, luego
`{ "status": "SHIPPED", "carrier": "Operador", "trackingNumber": "ABC-123" }`
y por último `{ "status": "DELIVERED" }`. Solo un pedido `PAID` puede
prepararse. El cliente consulta `GET /api/orders/:id/dispatch` para ver
el seguimiento; no se integra ninguna empresa de transporte real.

## API

Swagger UI: [`http://localhost:8082/api/docs`](http://localhost:8082/api/docs).
Especificación OpenAPI JSON: `/api/openapi.json`. Para probar operaciones
protegidas: obtener token en `GET /api/auth/csrf`, pegarlo en **Authorize →
csrfHeader**, iniciar sesión y conservar cookies del mismo navegador.

| Método | Ruta | Uso |
| --- | --- | --- |
| GET | `/api/health` | Verificar conexión a PostgreSQL |
| GET | `/api/categories` | Categorías disponibles |
| GET | `/api/products` | Productos publicados; filtros opcionales `categoryId`, `size`, `color`, `inStock=true/false`, `search` |
| GET | `/api/products/filters` | Tallas y colores para filtrar productos publicados |
| GET | `/api/products/:id` | Detalle, variantes y existencias |
| GET | `/api/admin/catalog-options` | Tallas, colores y marcas |
| GET | `/api/admin/products` | Todos los productos, incluidos los no publicados |
| GET | `/api/admin/products/:id` | Detalle administrativo |
| POST | `/api/admin/products` | Crear producto y variantes en una transacción |
| PUT | `/api/admin/products/:id` | Actualizar producto y variantes, conservando los IDs de SKU existentes |
| PATCH | `/api/admin/products/:id/variants/:variantId/stock` | Ajustar existencias con `{ "stock": 5, "reason": "Conteo físico", "expectedStock": 3 }` |
| GET | `/api/admin/products/:id/variants/:variantId/adjustments` | Últimos ajustes manuales de inventario |
| DELETE | `/api/admin/products/:id` | Despublicar el producto sin borrar sus datos |

Las rutas de catálogo `/api/admin/*` aceptan sesión `ROLE_ADMIN` o
`X-Admin-Key` para herramientas de confianza; **nunca** incluyas esa clave
en React. `ROLE_WAREHOUSE` puede consultar productos y ajustar existencias,
pero no cambiar precios ni publicación. El panel gestiona productos, categorías,
usuarios, referencias ficticias y despachos según el rol. `POST`, `PUT` y
`DELETE /api/categories` requieren administrador; `GET /api/stats/overview`
presenta totales e ingresos de pedidos con pago aprobado. Ejecuta
`npm run db:migrate` para crear el historial de ajustes antes de usar el panel.

Ejemplo de creación (PowerShell; cambia el valor de la clave):

```powershell
$csrfResponse = Invoke-WebRequest http://localhost:8082/api/auth/csrf -SessionVariable session
$csrf = ($csrfResponse.Content | ConvertFrom-Json).token
$headers = @{ 'X-Admin-Key' = 'TU_CLAVE_PRIVADA'; 'X-CSRF-TOKEN' = $csrf }
$body = @{
  name = 'Polo Coral'
  description = 'Algodón peruano'
  basePrice = 118.00
  categoryId = 1
  imageUrl = 'https://example.com/polo.jpg'
  isActive = $true
  variants = @(@{ sizeId = 1; colorId = 1; sku = 'POLO-XS-NEG'; stock = 10 })
} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Uri http://localhost:8082/api/admin/products -Method Post -WebSession $session -Headers $headers -ContentType 'application/json' -Body $body
```

El proxy de Vite apunta a `http://localhost:8082` durante el desarrollo local.
El checkout visual existe en `client/`; también puede probarse desde una
herramienta HTTP con cookies y CSRF. `PUT` de un producto no cambia el stock
de variantes existentes: usa `PATCH` para ajustar existencias.
