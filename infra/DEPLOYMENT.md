# Despliegue en producción

## Arquitectura (Railway + Supabase + Cloudflare Pages + Stripe)

```
Cloudflare DNS/WAF
  |-- Cloudflare Pages: frontend (aish.example.com)   -- estático, gratis, en el edge
  |-- Cloudflare Pages: admin (admin.example.com)        -- estático, gratis, en el edge
  |     (cada uno con public/_redirects proxeando /api/* hacia el backend en Railway)
  |
  \-- Railway
        |-- backend (FastAPI/Uvicorn)  -> api.example.com
        |-- Redis
        |-- celery_worker
        \-- celery_beat

Supabase: solo Postgres (el backend se conecta por DATABASE_URL, nada más de Supabase se usa)
Stripe: Checkout Session + webhook -> /webhooks/stripe
```

## Pasos

1. **Supabase**: crear un proyecto, copiar dos connection strings de la pestaña "Connection string":
   - Puerto **5432** (conexión directa) — se usa SOLO para correr `alembic upgrade head` (las migraciones necesitan sentencias preparadas, que el modo pooler no soporta bien).
   - Puerto **6543** (pooler, modo transacción) — es la que va en `DATABASE_URL` para el backend en producción.
2. **Stripe**: modo test primero. Copiar `STRIPE_SECRET_KEY` del dashboard. El `STRIPE_WEBHOOK_SECRET` se obtiene después de crear el endpoint del webhook (paso 6).
3. **Railway**: crear un proyecto, conectar el repo de GitHub. Crear 4 servicios apuntando cada uno a su carpeta (Railway detecta el `Dockerfile` de cada una):
   - `backend` → carpeta `backend/`, comando por defecto del Dockerfile (`uvicorn ...`)
   - `celery_worker` → misma carpeta `backend/`, override de comando: `celery -A app.core.celery_app.celery_app worker --loglevel=info`
   - `celery_beat` → mismo Dockerfile, comando: `celery -A app.core.celery_app.celery_app beat --loglevel=info`
   - Agregar el plugin de **Redis** de Railway (un clic) — usarlo tanto para `REDIS_URL` como para `RATE_LIMIT_STORAGE_URI` (con distinto número de base, ej. `/0` y `/1`).
4. **Variables de entorno en Railway** (mismas para `backend`, `celery_worker`, `celery_beat`): copiar de `backend/.env.example`, usando la `DATABASE_URL` de Supabase (puerto 6543), `REDIS_URL`/`RATE_LIMIT_STORAGE_URI` del plugin de Railway, `SECRET_KEY`/`CREDENTIALS_ENCRYPTION_KEY` generados nuevos (nunca reutilizar los de desarrollo), `STRIPE_SECRET_KEY`, y `FRONTEND_URL=https://aish.example.com`. Además: `ADMIN_URL` (URL del panel, se usa en los correos al admin), `ADMIN_NOTIFICATION_EMAIL` (recibe las compras pendientes, devoluciones y mensajes de contacto), las variables `SMTP_*`, `FULFILLMENT_ASYNC=true` y, si se usa, `SENTRY_DSN`.
5. **Migraciones y admin inicial** (una sola vez, usando la URL de Supabase puerto 5432):
   ```bash
   DATABASE_URL=postgresql+asyncpg://...:5432/postgres alembic upgrade head
   python -m scripts.create_admin admin@tudominio.com "password-seguro"
   ```
6. **Webhook de Stripe**: en el dashboard de Stripe, crear un endpoint apuntando a `https://api.example.com/webhooks/stripe`, eventos `checkout.session.completed` y `checkout.session.expired`. Copiar el signing secret a `STRIPE_WEBHOOK_SECRET` en Railway.
7. **Cloudflare Pages**: dos proyectos (frontend y admin), cada uno conectado al mismo repo pero con "root directory" distinto (`frontend/` y `admin/`), build command `npm run build`, output directory `dist`. Antes de desplegar, editar `public/_redirects` en cada carpeta reemplazando la URL de ejemplo por la URL real del backend en Railway.
8. **Cloudflare DNS**: `aish.example.com` → Cloudflare Pages (frontend), `admin.example.com` → Cloudflare Pages (admin), `api.example.com` → CNAME al dominio que da Railway para el backend. Todo en modo proxy (nube naranja) para TLS/WAF/DDoS automáticos.
9. **Stripe Tax** (opcional, recomendado): en el dashboard de Stripe → Tax, activarlo, poner la dirección de origen y registrar los estados donde la LLC debe recaudar sales tax; luego `STRIPE_AUTOMATIC_TAX=true` en Railway. Mientras esté en `false` no se cobra impuesto.
10. **CI**: `.github/workflows/backend-ci.yml` corre `pytest` en cada push/PR que toque `backend/`. Railway y Cloudflare Pages ya redespliegan solos en cada push al repo, no hace falta CD adicional.
11. **Backups**: Supabase hace backups automáticos en sus planes pagos. Además (o en el free tier), el workflow `db-backup` de GitHub Actions hace un `pg_dump` diario cifrado: agregar los secrets `BACKUP_DATABASE_URL` (conexión directa, puerto 5432, formato `postgresql://...`) y `BACKUP_PASSPHRASE` (guardar una copia fuera de GitHub). La tabla `api_credentials` guarda tokens cifrados: perderla sin backup implica reconectar todas las integraciones a mano.
12. **Rotación de `CREDENTIALS_ENCRYPTION_KEY`**: si se rota, hay que re-cifrar las filas existentes de `api_credentials` antes de desplegar la clave nueva, o se vuelven ilegibles.

## Alternativa: VPS propio con Docker Compose

Si en algún momento se prefiere un servidor propio en vez de Railway/Cloudflare Pages (más control, potencialmente más barato a mayor escala), `docker-compose.yml` + `infra/docker-compose.prod.yml` + `infra/Caddyfile` ya dejan ese camino listo: Caddy sirviendo TLS automático y hostear las 6 piezas (frontend, admin, backend, redis, celery_worker, celery_beat) en un solo VPS.

```bash
docker compose -f docker-compose.yml -f infra/docker-compose.prod.yml up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python -m scripts.create_admin admin@tudominio.com "password-seguro"
```
