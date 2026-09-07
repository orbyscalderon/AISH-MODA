import asyncio
import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.order import Order
from app.models.user import User

settings = get_settings()
logger = logging.getLogger(__name__)


def _send_email_sync(to_email: str, subject: str, html_body: str) -> None:
    if not settings.SMTP_HOST:
        logger.info("SMTP_HOST not configured - skipping email to %s (%s)", to_email, subject)
        return

    message = MIMEMultipart("alternative")
    message["Subject"] = subject
    message["From"] = settings.SMTP_FROM_EMAIL
    message["To"] = to_email
    message.attach(MIMEText(html_body, "html"))

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USERNAME and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
        server.sendmail(settings.SMTP_FROM_EMAIL, [to_email], message.as_string())


async def send_email(to_email: str, subject: str, html_body: str) -> None:
    """Any standard SMTP provider works here (Gmail, SES, SendGrid, Mailgun, Resend's
    SMTP relay, ...) - swapping providers later is just changing SMTP_* env vars.
    Runs the blocking smtplib call in a thread so it doesn't stall the event loop."""
    await asyncio.to_thread(_send_email_sync, to_email, subject, html_body)


async def _resolve_order_recipient(db: AsyncSession, order: Order) -> tuple[str, str] | None:
    """Returns (email, display_name) for either a registered customer or a guest
    order - guest orders have no User row, just the email captured at checkout."""
    if order.user_id:
        user = await db.get(User, order.user_id)
        if not user:
            return None
        return user.email, (user.full_name or user.email)
    if order.guest_email:
        return order.guest_email, order.guest_email
    return None


async def send_order_confirmation_email(db: AsyncSession, order: Order) -> None:
    recipient = await _resolve_order_recipient(db, order)
    if not recipient:
        return
    email, display_name = recipient

    order_ref = str(order.id)[:8]
    subject = f"Confirmación de tu pedido #{order_ref} - Tienda Abelina"
    html_body = f"""
    <h2>¡Gracias por tu compra, {display_name}!</h2>
    <p>Tu pedido <strong>#{order_ref}</strong> fue confirmado y ya está en preparación.</p>
    <p><strong>Total pagado:</strong> {settings.STORE_CURRENCY} {order.total_amount}</p>
    <p>Puedes revisar el estado y el número de seguimiento desde tu cuenta en la tienda.</p>
    <p>— Tienda Abelina</p>
    """
    await send_email(email, subject, html_body)


async def send_shipping_notification_email(db: AsyncSession, order: Order) -> None:
    recipient = await _resolve_order_recipient(db, order)
    if not recipient:
        return
    email, display_name = recipient

    order_ref = str(order.id)[:8]
    subject = f"Tu pedido #{order_ref} fue enviado - Tienda Abelina"
    tracking_line = (
        f"<p><strong>Número de seguimiento:</strong> {order.tracking_number}</p>"
        if order.tracking_number
        else ""
    )
    html_body = f"""
    <h2>¡Tu pedido va en camino, {display_name}!</h2>
    <p>Tu pedido <strong>#{order_ref}</strong> fue enviado.</p>
    {tracking_line}
    <p>— Tienda Abelina</p>
    """
    await send_email(email, subject, html_body)


async def send_password_reset_email(to_email: str, reset_url: str) -> None:
    subject = "Restablece tu contraseña - Tienda Abelina"
    html_body = f"""
    <h2>Restablece tu contraseña</h2>
    <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta. Si no fuiste tú, ignora este correo.</p>
    <p><a href="{reset_url}">{reset_url}</a></p>
    <p>Este enlace expira en 1 hora.</p>
    <p>— Tienda Abelina</p>
    """
    await send_email(to_email, subject, html_body)


async def send_verification_email(to_email: str, verify_url: str) -> None:
    subject = "Confirma tu correo - Tienda Abelina"
    html_body = f"""
    <h2>Confirma tu correo</h2>
    <p>Gracias por registrarte en Tienda Abelina. Confirma tu correo para poder finalizar compras:</p>
    <p><a href="{verify_url}">{verify_url}</a></p>
    <p>Este enlace expira en 24 horas.</p>
    <p>— Tienda Abelina</p>
    """
    await send_email(to_email, subject, html_body)


async def send_abandoned_cart_email(to_email: str, item_titles: list[str], cart_url: str) -> None:
    items_html = "".join(f"<li>{title}</li>" for title in item_titles)
    subject = "Dejaste algo en tu carrito - Tienda Abelina"
    html_body = f"""
    <h2>¿Olvidaste algo?</h2>
    <p>Todavía tienes estos productos esperándote en tu carrito:</p>
    <ul>{items_html}</ul>
    <p><a href="{cart_url}">Volver a mi carrito</a></p>
    <p>— Tienda Abelina</p>
    """
    await send_email(to_email, subject, html_body)
