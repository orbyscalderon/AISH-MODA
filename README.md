# AISH

Plataforma de dropshipping multi-proveedor (AliExpress, Amazon, Shein/eBay vía RapidAPI): backend FastAPI, tienda pública y panel de administración, con PostgreSQL, Redis y Celery.

## Estructura

```
backend/         API FastAPI + Postgres + Celery (ver backend/README implícito abajo)
  app/
    core/         configuración, seguridad (JWT, cifrado Fernet), Celery app
    db/           engine y sesión async de SQLAlchemy
    models/       products, product_variants, categories, orders, order_items,
                  users, api_credentials, pricing_rules, api_sync_logs,
                  admin_audit_logs, coupons, carts/cart_items, reviews,
                  wishlist_items
    schemas/      esquemas Pydantic de entrada/salida
    api/v1/       endpoints REST: auth, products (+ reseñas), categories, cart,
                  orders (+ checkout de invitado), admin, wishlist
    connectors/   clientes AliExpress / Amazon (PA-API 5.0, SigV4) / RapidAPI
                  (Shein, eBay) + normalizador a esquema único + registry
    services/     pricing (márgenes), currency, fulfillment, catalog (importar +
                  categorías jerárquicas), credentials (lectura/escritura cifrada),
                  payments (Stripe Checkout + verificación de webhooks + cupones),
                  email (confirmación, reset de contraseña, verificación, carrito
                  abandonado), analytics (dashboard de ventas), audit (log de admin)
    tasks/        tareas Celery: sync_products (descubrimiento), sync_stock
                  (precio/stock), abandoned_carts (recordatorio de carrito) —
                  corren por cron via celery beat
  alembic/         migraciones (0001 esquema inicial, 0002 Stripe + reset de
                   contraseña, 0003 verificación de email + cancelación/reembolso +
                   retry seguro, 0004 2FA + audit log + cupones + carrito
                   persistido, 0005 tracking de cupón en la orden, 0006 checkout
                   de invitado + reseñas + wishlist + galería de imágenes, 0007 cola
                   de compras + reembolsos + impuestos + devoluciones + dirección
                   guardada)
  scripts/         create_admin.py (crear/promover un admin), seed_demo_data.py
                   (catálogo de ejemplo sin depender de APIs externas)
  tests/

frontend/         Tienda pública (React + Vite + TS + Tailwind) — catálogo,
                  categorías con URL propia, ficha de producto, carrito, checkout
                  (Stripe), mi cuenta, pedidos, rastreo para invitados, envíos,
                  devoluciones, FAQ, contacto, aviso de cookies
admin/            Backoffice (React + Vite + TS + Tailwind) — importador de
                  productos, editor de productos/categorías, reglas de precio,
                  monitor de salud de APIs, compras pendientes, pedidos (con
                  reembolsos y devoluciones), clientes, reseñas, credenciales
infra/            Despliegue de producción: DEPLOYMENT.md (Railway + Supabase +
                  Cloudflare Pages + Stripe, con alternativa VPS+Docker Compose),
                  Caddyfile, docker-compose.prod.yml
.github/workflows/ CI: migraciones + pytest del backend, tests + build de frontend/ y
                  admin/ en cada push/PR; backup cifrado diario de la base (db-backup)
```

## Levantar el entorno local (todo con Docker)

1. Copiar `.env.example` (raíz del repo) a `.env` — es lo que `docker-compose.yml` inyecta en `backend`/`celery_worker`/`celery_beat` — y generar valores reales:
   ```bash
   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"   # CREDENTIALS_ENCRYPTION_KEY
   python -c "import secrets; print(secrets.token_urlsafe(32))"                                 # SECRET_KEY
   ```
2. Levantar todo (Postgres, Redis, backend, Celery worker+beat, tienda, admin):
   ```bash
   docker compose up --build
   ```
3. Aplicar migraciones:
   ```bash
   docker compose exec backend alembic upgrade head
   ```
4. Crear el primer usuario administrador:
   ```bash
   docker compose exec backend python -m scripts.create_admin admin@aishmoda.com "password-seguro"
   ```
5. (Opcional) Cargar catálogo de ejemplo para no arrancar con la tienda vacía — no requiere credenciales de ningún proveedor:
   ```bash
   docker compose exec backend python -m scripts.seed_demo_data
   ```
6. URLs:
   - API: `http://localhost:8000` (docs interactivos en `/docs`)
   - Tienda: `http://localhost:3000`
   - Panel admin: `http://localhost:3001` (login con el usuario creado en el paso 4)

## Conectar los proveedores externos

Cada conector (AliExpress, Amazon, Shein/eBay vía RapidAPI) puede configurarse de dos formas, y el panel/DB tiene prioridad sobre el `.env`:

- **`.env`**: `ALIEXPRESS_APP_KEY`/`SECRET`, `AMAZON_ACCESS_KEY`/`SECRET_KEY`/`PARTNER_TAG`, `RAPIDAPI_KEY`.
- **Panel admin / API** (`PUT /api/v1/admin/credentials`): guarda las credenciales cifradas (Fernet) en la tabla `api_credentials`; se usan automáticamente en la búsqueda, importación, sincronización y fulfillment de ese proveedor sin reiniciar el backend.

## Motor de precios

`Precio Venta = (Precio API × Margen%) + Costo Envío + Impuestos` (`app/services/pricing.py`). El margen por defecto viene de `DEFAULT_MARGIN_PERCENT` en `.env`; el panel admin permite overrides globales o por categoría vía `pricing_rules` (`GET/PUT/DELETE /api/v1/admin/pricing-rules`).

## Sincronización

`celery_beat` dispara `sync_all_products` (descubrimiento diario por palabras clave) y `sync_all_stock` (refresco de precio/stock cada hora) — ver `app/tasks/`. Cada corrida queda registrada en `api_sync_logs`, visible en el monitor de salud de APIs del panel admin.

## Gestión de catálogo desde el panel admin

Además de importar productos desde los proveedores, el panel permite:
- **Editar productos/variantes ya importados**: `PATCH /api/v1/admin/products/{id}` (título, descripción, marca, categoría, estado) y `PATCH /api/v1/admin/products/{id}/variants/{id}` (precio, stock, talla/color/tono, imagen).
- **Gestionar categorías a mano**: `POST/PATCH/DELETE /api/v1/admin/categories`, además del árbol que se auto-genera al importar. Borrar una categoría que aún tiene subcategorías, productos o una regla de precio devuelve 409 en vez de romper la base.
- **Llenar el catálogo de una vez**: `backend/scripts/import_catalog.py` busca en Shein (Otapi Shein vía RapidAPI) varias palabras clave por categoría (vestidos, blusas, pantalones, conjuntos, labiales, maquillaje, bolsos, joyería), trae el detalle completo de cada producto (galería, tallas, colores) y lo guarda en su categoría con el mismo cálculo de precio que el importador del panel. Los productos que ya existen se actualizan, no se duplican. Desde `backend/`: `.venv/Scripts/python.exe -m scripts.import_catalog --dry-run` para ver qué importaría, y sin `--dry-run` para importar (`--per-keyword 6` por defecto). La lista de palabras clave está en `CATALOG_PLAN`, dentro del mismo archivo. Requiere que `RAPIDAPI_KEY` tenga una suscripción activa a Otapi Shein.

## Variaciones de Amazon

El conector de Amazon no solo trae el ASIN buscado: al importar (`GetItems`), también consulta `GetVariations` para traer toda la familia de tallas/colores como variantes separadas del mismo producto. Si el ASIN no pertenece a una familia de variaciones, cae de vuelta a una sola variante (comportamiento anterior).

## Pagos: Stripe Checkout

`POST /api/v1/orders/checkout` reserva stock (con bloqueo de fila `SELECT ... FOR UPDATE`, a prueba de compras simultáneas sobre la misma variante) y crea una orden en estado `pending`, luego crea una Stripe Checkout Session y devuelve `{order, checkout_url}` — el cliente se redirige ahí a pagar. La orden **no** pasa a `paid`/`processing` ni se despacha a fulfillment en esta llamada: eso solo ocurre cuando Stripe confirma el pago vía webhook (`POST /webhooks/stripe`, eventos `checkout.session.completed` y `checkout.session.expired`). Si la sesión de Stripe expira sin pagar, el stock reservado se libera automáticamente y la orden pasa a `cancelled`. Si `STRIPE_SECRET_KEY` no está configurado, el checkout responde 503 (sin dejar stock reservado a medias) en vez de fallar de forma confusa.

Para probarlo en local: modo test de Stripe, `stripe listen --forward-to localhost:8000/webhooks/stripe` reenvía los eventos del webhook a tu máquina y te da un `whsec_...` temporal para `STRIPE_WEBHOOK_SECRET`.

## Correo: confirmación de pedido, envío, y recuperación de contraseña

`app/services/email.py` envía por SMTP estándar (funciona con Gmail, SES, SendGrid, Mailgun, el relay SMTP de Resend, etc. — cambiar de proveedor es solo cambiar las variables `SMTP_*`). Si `SMTP_HOST` no está configurado, los envíos se omiten silenciosamente (con un log), así que el checkout y el registro nunca fallan por falta de correo configurado en desarrollo.

- **Confirmación de pedido**: se envía automáticamente desde el webhook de Stripe, justo después de despachar el fulfillment.
- **Notificación de envío**: `PATCH /api/v1/admin/orders/{id}` manda un correo automático la primera vez que el pedido pasa a `shipped`, o si se le agrega número de seguimiento después de ya estar `shipped` — nunca se manda dos veces por el mismo evento.
- **Recuperación de contraseña**: `POST /api/v1/auth/forgot-password` (`{email}`, siempre responde 200 exista o no la cuenta, para no filtrar qué correos están registrados) genera un token de un solo uso (hash SHA-256 en DB, expira en 1 hora) y envía el enlace; `POST /api/v1/auth/reset-password` (`{token, new_password}`) lo consume. Ambos limitados a 5/min por IP.
- **Verificación de email**: el registro (`POST /api/v1/auth/register`) crea la cuenta con `is_verified=false` y manda un enlace de confirmación (`POST /api/v1/auth/verify-email`, token expira en 24h; `POST /api/v1/auth/resend-verification` para reenviarlo, 5/min). El login no la exige, pero **el checkout de un usuario registrado sí** — `get_current_verified_user`/`get_optional_verified_user` en `app/api/deps.py` devuelven 403 si el correo no está confirmado (un invitado, ver abajo, se salta esto por completo).

## Checkout de invitado, reseñas y lista de deseos

- **Checkout sin cuenta**: `POST /orders/checkout` funciona con o sin token — si no hay `Authorization: Bearer`, el request debe traer `guest_email` en su lugar (400 si falta ambos). La orden queda con `user_id=null` y `guest_email` guardado; el email de confirmación/envío se manda ahí igual que a un usuario registrado. Un invitado consulta su pedido con `GET /orders/guest/{order_id}?email=...` (sin login — probar el id de la orden junto con el correo es suficiente prueba de dueño, ya que el id no es adivinable) pero no puede cancelarlo desde ahí todavía (eso sigue requiriendo cuenta; un invitado que necesite cancelar contacta soporte).
- **Reseñas**: `GET /products/{id}/reviews` (público, trae `average_rating` + lista) y `POST /products/{id}/reviews` (autenticado, `{rating: 1-5, comment?}`, una reseña por usuario por producto — 400 en el segundo intento). `author_name` nunca expone el email crudo, usa el nombre si lo hay o "Cliente verificado". Moderación: `DELETE /admin/reviews/{id}`.
- **Lista de deseos**: `GET/POST/DELETE /wishlist/{product_id}` (autenticado) — agregar dos veces el mismo producto es idempotente, no error.
- **Galería de imágenes**: `ProductVariant.image_urls` (lista, además del `image_url` principal que ya existía) editable vía `PATCH /admin/products/{id}/variants/{id}` o al crear un producto manual, y poblada automáticamente al importar.

## Compras pendientes (fulfillment manual)

Solo AliExpress tiene compra automática por API. Todo lo demás (Shein, eBay, Amazon vía afiliado, productos propios, o una compra de AliExpress que falló) lo tiene que comprar una persona:

- **Aviso al admin**: en cuanto Stripe confirma el pago, se manda un correo a `ADMIN_NOTIFICATION_EMAIL` con cada artículo, su enlace al proveedor y la dirección de envío.
- **Cola en el panel** (`/fulfillment` en el admin, `GET /admin/fulfillment/queue`): todos los artículos de pedidos pagados que todavía no se compraron, agrupados por pedido, con botón para copiar la dirección y abrir el producto en el proveedor.
- **Marcar comprado** (`POST /admin/order-items/{id}/mark-purchased`, `{supplier_order_id}`): guarda el número de pedido del proveedor y lo saca de la cola. Una compra automática exitosa por API se marca sola.
- Un cliente ya no puede autocancelar un pedido cuando alguno de sus artículos ya fue comprado al proveedor (evita perder ese dinero); en ese caso solo puede pedir la devolución cuando lo reciba.
- **Fulfillment en segundo plano**: con `FULFILLMENT_ASYNC=true` el webhook de Stripe solo marca el pedido como pagado y encola `app.tasks.fulfillment.fulfill_order` en Celery (si el broker no responde, cae de vuelta a despachar en línea). Recomendado en producción.

## Reembolsos, devoluciones e impuestos

- **Reembolso desde el panel**: `POST /admin/orders/{id}/refund` (`{amount?, reason?, restock?}`) — total si no se da `amount`, parcial si sí; nunca más de lo cobrado (total + impuestos − ya reembolsado). Un reembolso total de un pedido no enviado lo cancela; uno de un pedido enviado/entregado conserva el estado y muestra el monto reembolsado. Se le avisa al cliente por correo y queda en el log de auditoría.
- **Devoluciones**: `POST /orders/{id}/return-request` (o `/orders/guest/{id}/return-request?email=` para invitados) con `{reason}` — solo pedidos `shipped`/`delivered`, dentro de 30 días de la entrega, una vez por pedido. Avisa al admin por correo y aparece marcado en el panel (filtro "Devolución solicitada"), donde se resuelve con un reembolso.
- **Impuestos (Stripe Tax)**: con `STRIPE_AUTOMATIC_TAX=true`, el checkout crea un Customer de Stripe con la dirección de envío y activa `automatic_tax`, así el impuesto se calcula por el estado de destino real. El impuesto cobrado se guarda en `orders.tax_amount` (aparte de `total_amount`, para que el dashboard de ventas no cuente impuestos como ingresos). **Antes de activarlo**: activar Stripe Tax en el dashboard y registrar los estados donde se recauda.
- **Entrega automática**: con `AUTO_DELIVER_AFTER_DAYS=N`, una tarea diaria pasa a `delivered` los pedidos enviados hace más de N días (0 = desactivado).
- **Rastreo**: el número de seguimiento se enlaza a 17TRACK (detecta el transportista solo: USPS, UPS, Yanwen, Cainiao…), en el correo de envío y en el detalle del pedido.

## Cuenta del cliente

`PATCH /auth/me` (nombre y dirección de envío guardada, que prellena el checkout), `POST /auth/change-password`, `DELETE /auth/me` (con contraseña: borra nombre, correo, dirección, carrito y wishlist y desactiva la cuenta; los pedidos se conservan anónimos por obligación contable). Un admin puede bloquear o reactivar clientes desde `/customers` (`PATCH /admin/customers/{id}`); una cuenta bloqueada no puede iniciar sesión. Los invitados consultan, cancelan o devuelven su pedido en `/order-lookup` con el número de pedido completo (va en el correo de confirmación) y su correo.

## Cancelación de pedidos y reintento de fulfillment

- **Cliente**: `POST /api/v1/orders/{id}/cancel` — si el pedido sigue `pending` (nunca se completó el pago) solo libera el stock reservado; si ya está `paid`/`processing`, además dispara un reembolso real vía Stripe (`stripe.Refund`) antes de liberar el stock. Si el reembolso falla, el pedido **no** se marca cancelado (evita un estado inconsistente: dinero cobrado + pedido cancelado sin reembolso). Pedidos `shipped`/`delivered` no se pueden autocancelar (409).
- **Admin**: `POST /api/v1/admin/orders/{id}/retry-fulfillment` reintenta solo los items cuyo despacho falló de verdad (`fulfillment_dispatched=false` por item) — nunca reintenta un item que ya se compró exitosamente en el proveedor, así que no hay riesgo de comprar dos veces por error.
- **Admin**: `POST /api/v1/admin/sync/products` y `/sync/stock` encolan las tareas de sincronización de inmediato en vez de esperar al horario de `celery_beat` (con timeout duro de 5s si Redis no responde, en vez de colgarse).
- **Admin**: `POST /api/v1/admin/products` crea un producto `source=manual` con sus variantes directamente (para catálogo propio, no sourced de ningún proveedor externo) — precio de costo/venta se dan explícitamente, sin cálculo automático de margen.

## Seguridad: rate limiting, 2FA, headers, auditoría

- **Rate limiting**: `/api/v1/auth/login` (10/min), `/api/v1/auth/register` (5/min) y `/api/v1/auth/forgot-password` + `/reset-password` (5/min c/u) están limitados por IP vía `slowapi` (`app/core/rate_limit.py`). El backend de almacenamiento es `RATE_LIMIT_STORAGE_URI` — por defecto `memory://` (funciona sin Redis, pero el límite es por proceso); en producción con varios workers, apuntarlo a Redis (ej. `redis://redis:6379/1`, separado del broker de Celery) para que el límite se respete entre todos. La IP real se lee de `CF-Connecting-IP` cuando la app está detrás de Cloudflare (`get_client_ip` en `rate_limit.py`), con fallback a `X-Forwarded-For` y luego a la conexión directa.
- **2FA (TOTP) para admins**: opcional por defecto; con `REQUIRE_ADMIN_2FA=true`, un admin sin 2FA solo puede entrar a la página Seguridad del panel (para activarlo) y `/admin/*` responde 403 hasta que lo haga — `POST /api/v1/auth/2fa/setup` genera un secreto (cifrado en DB), `POST /2fa/enable` lo confirma con un código real de la app autenticadora, `POST /2fa/disable` lo desactiva. Una vez activo, `POST /auth/login` exige un `totp_code` adicional (form field) para esa cuenta — las cuentas normales del frontend no se ven afectadas, esto solo aplica a `is_admin=true`.
- **Headers de seguridad**: el backend agrega `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y `Strict-Transport-Security` a toda respuesta (`app/main.py`); `frontend/public/_headers` y `admin/public/_headers` (formato Cloudflare Pages) agregan además una Content-Security-Policy — la del frontend permite el dominio de Stripe Checkout y de GA4/Meta Pixel, la del admin es más restrictiva al no necesitar ninguno de los dos.
- **Auditoría de acciones de admin**: cambios de precio/producto/categoría/credenciales/pedidos/cupones quedan registrados en `admin_audit_logs` (quién, qué, cuándo — nunca el valor de un secreto, solo que cambió), consultable vía `GET /api/v1/admin/audit-logs`.

## Cupones de descuento

`POST /api/v1/admin/coupons` crea un cupón (`percent` o `fixed`, monto mínimo de pedido opcional, límite de usos opcional, expiración opcional). En el checkout, `coupon_code` es opcional en `POST /orders/checkout` — se valida (existe, activo, no expirado, no agotado, cumple el mínimo) **antes** de tocar stock, y el descuento se aplica como un cupón real de Stripe creado al vuelo (`stripe.Coupon.create`, `duration=once`) para que se vea correctamente en la página de pago. `used_count` solo se incrementa si la sesión de Stripe se creó con éxito, nunca en un intento fallido.

## Dashboard de ventas

`GET /api/v1/admin/dashboard/summary?days=30` — ingresos totales, ticket promedio, ingresos por día, top 10 productos por ingresos, e ingresos por categoría, calculado solo sobre pedidos realmente confirmados (`paid`/`processing`/`shipped`/`delivered` — nunca `pending` ni `cancelled`). La agregación corre en Python, no SQL específico de Postgres, para no depender del dialecto.

## Carrito persistido y recordatorio de carrito abandonado

`GET/PUT /api/v1/cart` (autenticado) guarda una copia del carrito del cliente en el servidor — la fuente de verdad mientras compra sigue siendo el `localStorage` del frontend, pero el backend recibe una copia cada vez que el carrito cambia (`PUT` reemplaza todo el contenido). Sirve para dos cosas: que el carrito siga al cliente entre dispositivos, y para que `app/tasks/abandoned_carts.py` (corre cada hora vía celery beat) le mande un correo a quien dejó algo en el carrito hace más de 2 horas sin comprar — cada "episodio de abandono" solo genera un correo (se resetea si el carrito vuelve a cambiar).

## SEO: sitemap dinámico y datos estructurados

`GET /sitemap.xml` (backend, sin versionar bajo `/api/v1`) genera el sitemap en cada request a partir del catálogo real (todo producto `active`, con su `lastmod`) más las páginas estáticas — no es un archivo fijo, porque el catálogo cambia constantemente por la sincronización con proveedores. `frontend/public/_redirects` lo proxea a la raíz del dominio de la tienda (`/sitemap.xml`), que es donde Google lo espera; **no debe existir** `frontend/public/sitemap.xml` como archivo estático, o Cloudflare Pages lo serviría a él en vez de llegar al proxy. Cada ficha de producto además inyecta datos estructurados `Product` (schema.org) — precio, disponibilidad, y `AggregateRating` cuando el producto ya tiene reseñas — para habilitar estrellas de calificación en los resultados de búsqueda de Google.

## Tienda: páginas de ayuda, cookies y SEO

- Páginas `/shipping`, `/returns`, `/faq` y `/contact` (formulario que llega a `ADMIN_NOTIFICATION_EMAIL`, limitado a 3/min por IP y con campo trampa contra bots). Envíos y Devoluciones son **plantillas**: hay que revisar plazos y condiciones con la operación real antes de publicar.
- **Aviso de cookies**: GA4 y Meta Pixel solo se cargan si el visitante acepta (el aviso solo aparece si alguno de los dos está configurado); "Preferencias de cookies" en el pie de página lo vuelve a abrir.
- **SEO**: cada página fija su `<title>` y meta description; las categorías tienen URL propia (`/category/<slug>`, incluidas en el sitemap) en vez de `/?category=`.
- Moderación de reseñas en el panel (`/reviews`, `GET /admin/reviews?max_rating=`).
- **Guía de tallas** en `/size-guide`, enlazada desde el pie de página y junto al selector de talla del producto. Las medidas son orientativas y conviene ajustarlas a los proveedores reales.
- **Boletín**: el formulario del pie de página guarda el correo en `newsletter_subscribers` (`POST /api/v1/newsletter`, 5/min por IP, con campo trampa contra bots, y siempre responde lo mismo para no revelar quién está suscrito). En el panel, **Boletín** lista los suscriptores y descarga un CSV para importarlo en Mailchimp, Klaviyo u otra herramienta de email marketing.

## Monitoreo y backups

- **Sentry**: con `SENTRY_DSN` el backend y los workers de Celery reportan errores (sin datos personales: `send_default_pii=False`). Un webhook de Stripe que falla queda registrado antes de devolver el error, para que Stripe lo reintente.
- **Backups**: `.github/workflows/db-backup.yml` hace un `pg_dump` diario cifrado con GPG y lo guarda 30 días como artifact. Requiere los secrets `BACKUP_DATABASE_URL` y `BACKUP_PASSPHRASE` (sin ellos, el job se salta); las instrucciones de restauración están en el propio archivo.

## Seguridad: contraseñas

Registro y reset de contraseña exigen mínimo 8 caracteres, al menos una letra y un número (`validate_password_strength` en `app/schemas/auth.py`) — antes no había ningún mínimo. El login no se ve afectado (una cuenta ya creada con una contraseña débil de antes de este cambio sigue pudiendo entrar; el mínimo solo aplica al *fijar* una contraseña nueva).

## Despliegue en producción

Ver [`infra/DEPLOYMENT.md`](infra/DEPLOYMENT.md) — arquitectura de referencia: **Cloudflare Pages** (frontend + admin, estático) + **Railway** (backend + Redis + Celery) + **Supabase** (solo Postgres) + **Stripe**. También queda documentada una alternativa de VPS propio con Docker Compose + Caddy, ya lista en `docker-compose.yml` + `infra/docker-compose.prod.yml` + `infra/Caddyfile` si se prefiere ese camino.

Las carpetas `frontend/public/_redirects` y `admin/public/_redirects` proxean `/api/*` hacia el backend (evita CORS y no expone la URL de Railway en el código del cliente) — hay que reemplazar la URL de ejemplo ahí por la real antes de desplegar en Cloudflare Pages.

## Próximos pasos sugeridos

- Reemplazar la URL de ejemplo del backend (`tienda-abelina-backend.up.railway.app`) en `frontend/public/_redirects` y `admin/public/_redirects` por la real antes de desplegar.
- Configurar en producción `ADMIN_NOTIFICATION_EMAIL`, SMTP, `SENTRY_DSN`, `FULFILLMENT_ASYNC=true` y los secrets del backup.
- Activar Stripe Tax (y `STRIPE_AUTOMATIC_TAX=true`) después de confirmar con un contador en qué estados hay que recaudar.
- Revisar con la operación real (y con un abogado) los textos de Envíos, Devoluciones, Términos y Privacidad.
- Cargar credenciales reales de cada proveedor (AliExpress/Amazon/RapidAPI/Stripe) para probar todo de punta a punta: hoy los conectores están verificados con respuestas simuladas, no contra las APIs reales.
- Tests de punta a punta (Playwright) del flujo carrito → checkout → webhook → pedido.
- Sincronizar el número de seguimiento automáticamente desde el proveedor (hoy se carga a mano en el panel).
