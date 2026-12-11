# Validación del prototipo Coral

## Pruebas automatizadas

Desde `server/`, ejecutar `npm test` (validación de auth, catálogo, IGV,
pedido → pago ficticio → revisión → despacho, permisos e inventario). Las pruebas
de flujo HTTP simulan la base de datos; **no sustituyen** una prueba contra
PostgreSQL real. Desde `client/`, ejecutar `npm test`, `npm run lint` y
`npm run build`.

## Comprobación manual con PostgreSQL local

Primero configurar `server/.env`, ejecutar `npm run db:migrate` y
`npm run db:seed`, crear el administrador con `npm run admin:create`, y
arrancar API y cliente según los README. No usar credenciales ni transferencias
reales: `SIM-001` es una referencia totalmente inventada.

1. Crear y publicar una prenda con dos tallas/colores y stock desde `/admin/products/new`.
   Comprobar la búsqueda y filtros de talla, color y disponibilidad en `/products`.
   Cambiar el precio de una variante y comprobar que el detalle aplica ese precio.
2. Crear un cliente, añadir dos prendas al carrito, modificar cantidades, entrar en
   `/checkout`, comprobar IGV incluido y confirmar. Verificar pedido pendiente,
   artículos y reducción de stock. Repetir con stock insuficiente: debe rechazarse
   sin borrar el carrito ni crear un pedido nuevo.
3. Enviar `SIM-001` como Yape desde el pedido. En `/admin/payments`, rechazarlo;
   comprobar que el cliente puede enviar una nueva referencia `SIM-002` como Plin.
   Aprobarla; verificar que el pedido pasa a «Pago aprobado». Intentar enviar una
   referencia real o preparar el pedido antes de aprobar: ambos casos deben fallar.
4. Desde `/admin/orders`, preparar el pedido, intentar enviarlo sin transportista
   (debe fallar), agregar transportista y código, enviarlo y marcarlo entregado.
   Revisar el historial y seguimiento desde `/account` y `/orders/:id`.
5. En `/admin/inventory`, registrar un ajuste con motivo; comprobar el historial.
   Repetir desde dos pestañas con stock inicial distinto: el cambio desactualizado
   debe rechazarse. Comprobar que `ROLE_WAREHOUSE` no edita precios ni productos y
   que `ROLE_MANAGER` puede revisar pagos, pero no cambiar el catálogo.
6. Probar en un móvil Android y otro iOS (o sus emuladores), y en escritorio:
   filtros, formularios, carrito, pago ficticio, navegación por teclado, estados de
   error y despachos. Registrar capturas, hallazgos y correcciones.

**Pendiente de evidencia externa:** ejecución de estos pasos con una base local,
pruebas con usuarios reales, capturas de usabilidad y URL del despliegue. No se
declaran superados hasta realizarlos.
