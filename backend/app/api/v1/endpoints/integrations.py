import logging
import uuid

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import PlainTextResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_admin
from app.connectors.aliexpress import AliExpressConnector
from app.core.config import get_settings
from app.db.session import get_db
from app.models.api_sync_log import ApiSyncLog
from app.models.user import User
from app.services.audit import log_admin_action
from app.services.credentials import get_provider_credentials, set_provider_credentials

logger = logging.getLogger(__name__)
router = APIRouter()
settings = get_settings()


@router.get("/aliexpress/authorize-url")
async def get_aliexpress_authorize_url(
    db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> dict[str, str]:
    """Admin-only: the URL to send the browser to in order to authorize (or
    re-authorize) an AliExpress dropshipper account. AliExpress redirects back to
    ALIEXPRESS_REDIRECT_URI with a `code`, handled by the public callback below.
    The admin's own id rides along as `state` so the callback (which runs with no
    JWT - it's AliExpress's browser redirect, not an authenticated API call) can
    still attribute the audit log entry to whoever initiated the connection."""
    credentials = await get_provider_credentials(db, "aliexpress")
    app_key = (credentials or {}).get("app_key", settings.ALIEXPRESS_APP_KEY)
    return {
        "authorize_url": AliExpressConnector.build_authorize_url(
            app_key, settings.ALIEXPRESS_REDIRECT_URI, state=str(admin.id)
        )
    }


@router.get("/aliexpress/callback")
async def aliexpress_oauth_callback(
    code: str | None = Query(default=None),
    error: str | None = Query(default=None),
    state: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """Public - this is where AliExpress's browser redirect lands after the admin
    authorizes (or denies) access. No admin JWT is available here (it's a plain
    browser navigation from AliExpress, not an API call from our own frontend), so
    the result is reported back via a redirect query param instead of a JSON body."""
    settings_url = f"{settings.ADMIN_URL}/settings"

    if error or not code:
        logger.warning("AliExpress OAuth callback returned an error: %s", error)
        return RedirectResponse(f"{settings_url}?aliexpress=error")

    existing = await get_provider_credentials(db, "aliexpress") or {}
    app_key = existing.get("app_key", settings.ALIEXPRESS_APP_KEY)
    app_secret = existing.get("app_secret", settings.ALIEXPRESS_APP_SECRET)

    connector = AliExpressConnector({"app_key": app_key, "app_secret": app_secret})
    try:
        token_response = await connector.exchange_code_for_token(code)
    except Exception:
        logger.exception("AliExpress token exchange failed")
        return RedirectResponse(f"{settings_url}?aliexpress=error")
    finally:
        await connector.aclose()

    if "access_token" not in token_response:
        logger.error("AliExpress token exchange response missing access_token: %s", token_response)
        return RedirectResponse(f"{settings_url}?aliexpress=error")

    await set_provider_credentials(
        db,
        "aliexpress",
        {
            "app_key": app_key or "",
            "app_secret": app_secret or "",
            "access_token": token_response["access_token"],
            "refresh_token": token_response.get("refresh_token", ""),
            "expire_time": str(token_response.get("expire_time", "")),
        },
    )
    if state:
        try:
            log_admin_action(db, uuid.UUID(state), "integrations.aliexpress.connected", "api_credential", "aliexpress")
        except ValueError:
            pass
    await db.commit()

    return RedirectResponse(f"{settings_url}?aliexpress=connected")


@router.get("/aliexpress/webhook")
@router.post("/aliexpress/webhook")
async def aliexpress_webhook(request: Request, db: AsyncSession = Depends(get_db)) -> PlainTextResponse:
    """Public - the Callback URL for AliExpress's message-push subscriptions
    (Order/Product/Logistics/System notifications, configured separately from the
    OAuth callback above under "Webhooks" in the App Console). AliExpress's
    "Verify" button and every subsequent push both land here.

    The exact push payload shape isn't in reach (the Open Platform docs page is
    client-rendered, couldn't be scraped) - rather than guess at parsing and
    silently drop or mis-handle real messages, this logs every request verbatim
    to api_sync_logs (both to satisfy "Verify", which just needs a 200, and so we
    can read the real payload shape there on the first live push and wire up
    proper handling then - the same approach that worked for the ds.* API params).
    A 200 with a short plain-text body is the safest generic ack across webhook
    conventions; adjust here once a real payload/expected-response shape is seen.
    """
    body_bytes = await request.body()
    try:
        body_text = body_bytes.decode("utf-8")
    except UnicodeDecodeError:
        body_text = repr(body_bytes)

    db.add(
        ApiSyncLog(
            provider="aliexpress",
            action="webhook",
            status="received",
            message=f"{request.method} query={dict(request.query_params)} body={body_text}"[:2000],
        )
    )
    await db.commit()
    logger.info("AliExpress webhook received: method=%s query=%s body=%s", request.method, dict(request.query_params), body_text)

    return PlainTextResponse("success")
