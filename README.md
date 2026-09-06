# Tienda Abelina

Plataforma de dropshipping multi-proveedor (AliExpress, Amazon, Shein/eBay vía RapidAPI): backend FastAPI, tienda pública y panel de administración, con PostgreSQL, Redis y Celery.

## Estructura

```
backend/         API FastAPI + Postgres + Celery (ver backend/README implícito abajo)
  app/
    core/         configuración, seguridad (JWT, cifrado Fernet), Celery app
    db/           engine y sesión async de SQLAlchemy
    models/       products, product_variants, categories, orders, order_items,
                  users, api_credentials, pricing_rules, api_sync_logs
    schemas/      esquemas Pydantic de entrada/salida
    api/v1/       endpoints REST: auth, products, categories, cart, orders, admin
    connectors/   clientes AliExpress / Amazon (PA-API 5.0, SigV4) / RapidAPI
                  (Shein, eBay) + normalizador a esquema único + registry
    services/     pricing (márgenes), currency, fulfillment, catalog (importar +
                  categorías jerárquicas), credentials (lectura/escritura cifrada),
                  payments (Stripe Checkout + verificación de webhooks), email
                  (confirmación de pedido, recuperación de contraseña)
    tasks/        tareas Celery: sync_products (descubrimiento) y sync_stock
                  (precio/stock), corren por cron via celery beat
  alembic/         migraciones (0001 esquema inicial, 0002 Stripe + reset de contraseña,
                   0003 verificación de email + cancelación/reembolso + retry seguro)
  scripts/         create_admin.py (crear/promover un admin), seed_demo_data.py
                   (catálogo de ejemplo sin depender de APIs externas)
  tests/

frontend/         Tienda pública (React + Vite + TS + Tailwind) — catálogo,
                  ficha de producto, carrito, checkout (Stripe), cuenta/pedidos,
                  recuperación de contraseña
admin/            Backoffice (React + Vite + TS + Tailwind) — importador de
                  productos, editor de productos/categorías, reglas de precio,
                  monitor de salud de APIs, pedidos, credenciales de proveedores
infra/            Despliegue de producción: DEPLOYMENT.md (Railway + Supabase +
                  Cloudflare Pages + Stripe, con alternativa VPS+Docker Compose),
                  Caddyfile, docker-compose.prod.yml
.github/workflows/ CI: pytest del backend, build de frontend/ y admin/ en cada push/PR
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
   docker compose exec backend python -m scripts.create_admin admin@tienda.com "password-seguro"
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

## Variaciones de Amazon

El conector de Amazon no solo trae el ASIN buscado: al importar (`GetItems`), también consulta `GetVariations` para traer toda la familia de tallas/colores como variantes separadas del mismo producto. Si el ASIN no pertenece a una familia de variaciones, cae de vuelta a una sola variante (comportamiento anterior).

## Pagos: Stripe Checkout

`POST /api/v1/orders/checkout` reserva stock (con bloqueo de fila `SELECT ... FOR UPDATE`, a prueba de compras simultáneas sobre la misma variante) y crea una orden en estado `pending`, luego crea una Stripe Checkout Session y devuelve `{order, checkout_url}` — el cliente se redirige ahí a pagar. La orden **no** pasa a `paid`/`processing` ni se despacha a fulfillment en esta llamada: eso solo ocurre cuando Stripe confirma el pago vía webhook (`POST /webhooks/stripe`, eventos `checkout.session.completed` y `checkout.session.expired`). Si la sesión de Stripe expira sin pagar, el stock reservado se libera automáticamente y la orden pasa a `cancelled`. Si `STRIPE_SECRET_KEY` no está configurado, el checkout responde 503 (sin dejar stock reservado a medias) en vez de fallar de forma confusa.

Para probarlo en local: modo test de Stripe, `stripe listen --forward-to localhost:8000/webhooks/stripe` reenvía los eventos del webhook a tu máquina y te da un `whsec_...` temporal para `STRIPE_WEBHOOK_SECRET`.

## Correo: confirmación de pedido y recuperación de contraseña

`app/services/email.py` envía por SMTP estándar (funciona con Gmail, SES, SendGrid, Mailgun, el relay SMTP de Resend, etc. — cambiar de proveedor es solo cambiar las variables `SMTP_*`). Si `SMTP_HOST` no está configurado, los envíos se omiten silenciosamente (con un log), así que el checkout y el registro nunca fallan por falta de correo configurado en desarrollo.

- **Confirmación de pedido**: se envía automáticamente desde el webhook de Stripe, justo después de despachar el fulfillment.
- **Recuperación de contraseña**: `POST /api/v1/auth/forgot-password` (`{email}`, siempre responde 200 exista o no la cuenta, para no filtrar qué correos están registrados) genera un token de un solo uso (hash SHA-256 en DB, expira en 1 hora) y envía el enlace; `POST /api/v1/auth/reset-password` (`{token, new_password}`) lo consume. Ambos limitados a 5/min por IP.
- **Verificación de email**: el registro (`POST /api/v1/auth/register`) crea la cuenta con `is_verified=false` y manda un enlace de confirmación (`POST /api/v1/auth/verify-email`, token expira en 24h; `POST /api/v1/auth/resend-verification` para reenviarlo, 5/min). El login no la exige, pero **el checkout sí** — `get_current_verified_user` en `app/api/deps.py` devuelve 403 si el correo no está confirmado.

## Cancelación de pedidos y reintento de fulfillment

- **Cliente**: `POST /api/v1/orders/{id}/cancel` — si el pedido sigue `pending` (nunca se completó el pago) solo libera el stock reservado; si ya está `paid`/`processing`, además dispara un reembolso real vía Stripe (`stripe.Refund`) antes de liberar el stock. Si el reembolso falla, el pedido **no** se marca cancelado (evita un estado inconsistente: dinero cobrado + pedido cancelado sin reembolso). Pedidos `shipped`/`delivered` no se pueden autocancelar (409).
- **Admin**: `POST /api/v1/admin/orders/{id}/retry-fulfillment` reintenta solo los items cuyo despacho falló de verdad (`fulfillment_dispatched=false` por item) — nunca reintenta un item que ya se compró exitosamente en el proveedor, así que no hay riesgo de comprar dos veces por error.
- **Admin**: `POST /api/v1/admin/sync/products` y `/sync/stock` encolan las tareas de sincronización de inmediato en vez de esperar al horario de `celery_beat` (con timeout duro de 5s si Redis no responde, en vez de colgarse).
- **Admin**: `POST /api/v1/admin/products` crea un producto `source=manual` con sus variantes directamente (para catálogo propio, no sourced de ningún proveedor externo) — precio de costo/venta se dan explícitamente, sin cálculo automático de margen.

## Seguridad: rate limiting

`/api/v1/auth/login` (10/min), `/api/v1/auth/register` (5/min) y `/api/v1/auth/forgot-password` + `/reset-password` (5/min c/u) están limitados por IP vía `slowapi` (`app/core/rate_limit.py`). El backend de almacenamiento es `RATE_LIMIT_STORAGE_URI` — por defecto `memory://` (funciona sin Redis, pero el límite es por proceso); en producción con varios workers, apuntarlo a Redis (ej. `redis://redis:6379/1`, separado del broker de Celery) para que el límite se respete entre todos. La IP real se lee de `CF-Connecting-IP` cuando la app está detrás de Cloudflare (`get_client_ip` en `rate_limit.py`), con fallback a `X-Forwarded-For` y luego a la conexión directa.

## Despliegue en producción

Ver [`infra/DEPLOYMENT.md`](infra/DEPLOYMENT.md) — arquitectura de referencia: **Cloudflare Pages** (frontend + admin, estático) + **Railway** (backend + Redis + Celery) + **Supabase** (solo Postgres) + **Stripe**. También queda documentada una alternativa de VPS propio con Docker Compose + Caddy, ya lista en `docker-compose.yml` + `infra/docker-compose.prod.yml` + `infra/Caddyfile` si se prefiere ese camino.

Las carpetas `frontend/public/_redirects` y `admin/public/_redirects` proxean `/api/*` hacia el backend (evita CORS y no expone la URL de Railway en el código del cliente) — hay que reemplazar la URL de ejemplo ahí por la real antes de desplegar en Cloudflare Pages.

## Próximos pasos sugeridos

- Cargar credenciales reales de cada proveedor (AliExpress/Amazon/RapidAPI/Stripe) para probar todo end-to-end — hoy los conectores están verificados por estructura/firma y tests con respuestas simuladas, no contra las APIs reales en vivo.
- Mover el despacho de fulfillment (dentro del webhook de Stripe) a una tarea de Celery si los pedidos empiezan a traer muchos items — hoy corre síncrono dentro de la respuesta al webhook, aceptable para el volumen inicial pero no indefinidamente.
- Páginas legales (Términos, Privacidad), SEO básico (meta tags/sitemap.xml) y analytics (GA4/Meta Pixel) en el frontend — backend no bloquea nada de esto, es trabajo de `frontend/`.
- Acciones en lote en el panel admin (cambiar precio o forzar sincronización de varios productos a la vez) — hoy es uno por uno o vía `pricing_rules` por categoría.
- Tests automatizados de frontend/admin (Vitest/Playwright) — hoy el CI de esas dos carpetas solo verifica que compilen.
