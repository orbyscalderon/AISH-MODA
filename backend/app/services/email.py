import asyncio
import html
import logging
import smtplib
from urllib.parse import quote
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
    subject = f"Confirmación de tu pedido #{order_ref} - AISH"
    html_body = f"""
    <h2>¡Gracias por tu compra, {display_name}!</h2>
    <p>Tu pedido <strong>#{order_ref}</strong> fue confirmado y ya está en preparación.</p>
    <p><strong>Total pagado:</strong> {settings.STORE_CURRENCY} {order.total_amount}</p>
    <p>Número de pedido completo: <code>{order.id}</code></p>
    <p><a href="{_order_status_url(order, email)}">Ver el estado de mi pedido</a></p>
    <p>— AISH</p>
    """
    await send_email(email, subject, html_body)


def _order_status_url(order: Order, email: str) -> str:
    """Registered customers see the order in their account; guests get a
    pre-filled lookup link (order id + checkout email is their proof of ownership)."""
    base = settings.FRONTEND_URL.rstrip("/")
    if order.user_id:
        return f"{base}/account/orders/{order.id}"
    return f"{base}/order-lookup?order={order.id}&email={quote(email)}"


async def send_shipping_notification_email(db: AsyncSession, order: Order) -> None:
    recipient = await _resolve_order_recipient(db, order)
    if not recipient:
        return
    email, display_name = recipient

    order_ref = str(order.id)[:8]
    subject = f"Tu pedido #{order_ref} fue enviado - AISH"
    tracking_line = (
        f"<p><strong>Número de seguimiento:</strong> {html.escape(order.tracking_number)}</p>"
        f'<p><a href="{tracking_url(order.tracking_number)}">Rastrear mi paquete</a></p>'
        if order.tracking_number
        else ""
    )
    html_body = f"""
    <h2>¡Tu pedido va en camino, {display_name}!</h2>
    <p>Tu pedido <strong>#{order_ref}</strong> fue enviado.</p>
    {tracking_line}
    <p><a href="{_order_status_url(order, email)}">Ver mi pedido</a></p>
    <p>— AISH</p>
    """
    await send_email(email, subject, html_body)


def tracking_url(tracking_number: str) -> str:
    """Universal carrier-agnostic tracking page (detects USPS/UPS/FedEx/Yanwen/
    Cainiao/etc. from the number itself) - suppliers like Shein and AliExpress
    hand out numbers from many different carriers."""
    return f"https://t.17track.net/en#nums={quote(tracking_number.strip())}"


async def send_refund_email(db: AsyncSession, order: Order, amount) -> None:
    recipient = await _resolve_order_recipient(db, order)
    if not recipient:
        return
    email, display_name = recipient
    order_ref = str(order.id)[:8]
    subject = f"Reembolso de tu pedido #{order_ref} - AISH"
    html_body = f"""
    <h2>Procesamos tu reembolso, {html.escape(display_name)}</h2>
    <p>Reembolsamos <strong>{settings.STORE_CURRENCY} {amount}</strong> de tu pedido <strong>#{order_ref}</strong>
    a tu método de pago original.</p>
    <p>Según tu banco, puede tardar de 5 a 10 días hábiles en verse reflejado.</p>
    <p>— AISH</p>
    """
    await send_email(email, subject, html_body)


async def send_admin_email(subject: str, html_body: str) -> None:
    if not settings.ADMIN_NOTIFICATION_EMAIL:
        logger.warning("ADMIN_NOTIFICATION_EMAIL not configured - admin alert not sent: %s", subject)
        return
    await send_email(settings.ADMIN_NOTIFICATION_EMAIL, subject, html_body)


async def send_admin_purchase_needed_email(order: Order, manual_items: list[dict]) -> None:
    """Sent right after payment for every order that has items nobody has bought
    from the supplier yet - without it, a paid Shein order would only ever show
    up as a row in api_sync_logs."""
    if not manual_items:
        return
    order_ref = str(order.id)[:8]
    rows = ""
    for item in manual_items:
        link = f'<a href="{html.escape(item["url"])}">Abrir</a>' if item["url"] else "-"
        failed_note = " (falló la compra automática)" if item["failed"] else ""
        rows += (
            "<tr>"
            f"<td>{html.escape(item['title'])}</td>"
            f"<td>{html.escape(item['variant'] or '-')}</td>"
            f"<td>{item['quantity']}</td>"
            f"<td>{html.escape(item['source'])}{failed_note}</td>"
            f"<td>{link}</td>"
            "</tr>"
        )
    address = order.shipping_address or {}
    address_html = html.escape(
        ", ".join(
            str(address.get(key))
            for key in ("full_name", "address_line1", "address_line2", "city", "state", "postal_code", "country", "phone")
            if address.get(key)
        )
    )
    subject = f"🛒 Compra pendiente: pedido #{order_ref} ({len(manual_items)} artículo(s))"
    html_body = f"""
    <h2>Nuevo pedido pagado que hay que comprar al proveedor</h2>
    <p>Pedido <strong>#{order_ref}</strong> — total {settings.STORE_CURRENCY} {order.total_amount}</p>
    <table border="1" cellpadding="6" cellspacing="0">
      <tr><th>Producto</th><th>Variante</th><th>Cant.</th><th>Proveedor</th><th>Enlace</th></tr>
      {rows}
    </table>
    <p><strong>Enviar a:</strong> {address_html}</p>
    <p><a href="{settings.ADMIN_URL}/fulfillment">Abrir la cola de compras en el panel</a></p>
    """
    await send_admin_email(subject, html_body)


async def send_admin_return_request_email(order: Order, reason: str) -> None:
    order_ref = str(order.id)[:8]
    subject = f"↩️ Solicitud de devolución: pedido #{order_ref}"
    html_body = f"""
    <h2>Un cliente pidió devolver su pedido</h2>
    <p>Pedido <strong>#{order_ref}</strong> — total {settings.STORE_CURRENCY} {order.total_amount}</p>
    <p><strong>Motivo:</strong> {html.escape(reason)}</p>
    <p><a href="{settings.ADMIN_URL}/orders">Revisarlo en el panel</a></p>
    """
    await send_admin_email(subject, html_body)


async def send_contact_message_email(name: str, email: str, order_ref: str | None, message: str) -> None:
    subject = f"✉️ Mensaje de contacto de {name}"
    html_body = f"""
    <h2>Nuevo mensaje desde el formulario de contacto</h2>
    <p><strong>Nombre:</strong> {html.escape(name)}</p>
    <p><strong>Correo:</strong> {html.escape(email)}</p>
    <p><strong>Pedido:</strong> {html.escape(order_ref or '-')}</p>
    <p style="white-space:pre-wrap">{html.escape(message)}</p>
    """
    await send_admin_email(subject, html_body)


async def send_password_reset_email(to_email: str, reset_url: str) -> None:
    subject = "Restablece tu contraseña - AISH"
    html_body = f"""
    <h2>Restablece tu contraseña</h2>
    <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta. Si no fuiste tú, ignora este correo.</p>
    <p><a href="{reset_url}">{reset_url}</a></p>
    <p>Este enlace expira en 1 hora.</p>
    <p>— AISH</p>
    """
    await send_email(to_email, subject, html_body)


async def send_verification_email(to_email: str, verify_url: str) -> None:
    subject = "Confirma tu correo - AISH"
    html_body = f"""
    <h2>Confirma tu correo</h2>
    <p>Gracias por registrarte en AISH. Confirma tu correo para poder finalizar compras:</p>
    <p><a href="{verify_url}">{verify_url}</a></p>
    <p>Este enlace expira en 24 horas.</p>
    <p>— AISH</p>
    """
    await send_email(to_email, subject, html_body)


async def send_abandoned_cart_email(to_email: str, item_titles: list[str], cart_url: str) -> None:
    items_html = "".join(f"<li>{title}</li>" for title in item_titles)
    subject = "Dejaste algo en tu carrito - AISH"
    html_body = f"""
    <h2>¿Olvidaste algo?</h2>
    <p>Todavía tienes estos productos esperándote en tu carrito:</p>
    <ul>{items_html}</ul>
    <p><a href="{cart_url}">Volver a mi carrito</a></p>
    <p>— AISH</p>
    """
    await send_email(to_email, subject, html_body)
