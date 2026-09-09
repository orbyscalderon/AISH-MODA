import asyncio
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_admin
from app.connectors.registry import get_connector
from app.core.celery_app import celery_app
from app.db.session import get_db
from app.models.api_credential import ApiCredential
from app.models.api_sync_log import ApiSyncLog
from app.models.audit_log import AdminAuditLog
from app.models.category import Category, category_tree_options
from app.models.coupon import Coupon
from app.models.order import Order, OrderItem, OrderStatus
from app.models.pricing_rule import PricingRule
from app.models.product import Product, ProductSource, ProductStatus, ProductVariant
from app.models.review import Review
from app.models.user import User
from app.schemas.admin import (
    AdminOrderUpdateIn,
    ApiCredentialIn,
    ApiCredentialOut,
    ApiSyncLogOut,
    AuditLogOut,
    CategoryIn,
    CategoryUpdateIn,
    CouponIn,
    CouponOut,
    CouponUpdateIn,
    DashboardSummaryOut,
    ImportProductIn,
    PricingRuleIn,
    PricingRuleOut,
    ProductBatchIn,
    ProductBatchResultOut,
    ProductCreateIn,
    ProductUpdateIn,
    SearchResultOut,
    VariantUpdateIn,
)
from app.schemas.category import CategoryOut
from app.schemas.order import OrderOut
from app.schemas.product import ProductOut
from app.services.analytics import get_sales_summary
from app.services.audit import log_admin_action
from app.services.catalog import slugify, upsert_product
from app.services.credentials import get_provider_credentials, set_provider_credentials
from app.services.email import send_shipping_notification_email
from app.services.fulfillment import dispatch_order_item

logger = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(get_current_admin)])


@router.get("/search", response_model=list[SearchResultOut])
async def search_external_catalog(
    source: ProductSource, q: str, page: int = 1, db: AsyncSession = Depends(get_db)
) -> list[SearchResultOut]:
    credentials = await get_provider_credentials(db, source.value)
    connector = get_connector(source, credentials)
    try:
        results = await connector.search_products(q, page=page)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    finally:
        await connector.aclose()

    return [
        SearchResultOut(
            external_id=item.external_id,
            source=item.source,
            title=item.title,
            brand=item.brand,
            image_url=item.variants[0].image_url if item.variants else None,
            price=item.variants[0].cost_price if item.variants else None,
        )
        for item in results
    ]


@router.post("/import", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def import_product(payload: ImportProductIn, db: AsyncSession = Depends(get_db)) -> ProductOut:
    credentials = await get_provider_credentials(db, payload.source.value)
    connector = get_connector(payload.source, credentials)
    try:
        normalized = await connector.get_product_detail(payload.external_id)
    except Exception as exc:
        db.add(
            ApiSyncLog(provider=payload.source.value, action="import", status="error", message=str(exc)[:2000])
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    finally:
        await connector.aclose()

    product = await upsert_product(db, normalized)
    db.add(
        ApiSyncLog(provider=payload.source.value, action="import", status="success", message=product.title)
    )
    await db.commit()
    await db.refresh(product, attribute_names=["variants"])
    return product


@router.get("/pricing-rules", response_model=list[PricingRuleOut])
async def list_pricing_rules(db: AsyncSession = Depends(get_db)) -> list[PricingRule]:
    result = await db.scalars(select(PricingRule))
    return list(result.all())


@router.put("/pricing-rules", response_model=PricingRuleOut)
async def upsert_pricing_rule(
    payload: PricingRuleIn, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> PricingRule:
    rule = await db.scalar(select(PricingRule).where(PricingRule.category_id == payload.category_id))
    if rule:
        rule.margin_percent = payload.margin_percent
    else:
        rule = PricingRule(category_id=payload.category_id, margin_percent=payload.margin_percent)
        db.add(rule)
    await db.flush()
    log_admin_action(
        db, admin.id, "pricing_rule.upsert", "pricing_rule", rule.id,
        {"category_id": str(payload.category_id) if payload.category_id else None, "margin_percent": str(payload.margin_percent)},
    )
    await db.commit()
    await db.refresh(rule)
    return rule


@router.delete("/pricing-rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pricing_rule(
    rule_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> None:
    rule = await db.get(PricingRule, rule_id)
    if rule:
        await db.delete(rule)
        log_admin_action(db, admin.id, "pricing_rule.delete", "pricing_rule", rule_id)
        await db.commit()


@router.get("/api-logs", response_model=list[ApiSyncLogOut])
async def list_api_logs(
    db: AsyncSession = Depends(get_db),
    provider: str | None = None,
    log_status: str | None = None,
    limit: int = 100,
) -> list[ApiSyncLog]:
    stmt = select(ApiSyncLog).order_by(ApiSyncLog.created_at.desc()).limit(limit)
    if provider:
        stmt = stmt.where(ApiSyncLog.provider == provider)
    if log_status:
        stmt = stmt.where(ApiSyncLog.status == log_status)
    result = await db.scalars(stmt)
    return list(result.all())


@router.get("/orders", response_model=list[OrderOut])
async def list_all_orders(db: AsyncSession = Depends(get_db)) -> list[Order]:
    stmt = select(Order).options(selectinload(Order.items)).order_by(Order.created_at.desc())
    result = await db.scalars(stmt)
    return list(result.all())


@router.patch("/orders/{order_id}", response_model=OrderOut)
async def update_order(
    order_id: uuid.UUID,
    payload: AdminOrderUpdateIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
) -> Order:
    order = await db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    was_shipped = order.status == OrderStatus.shipped
    had_tracking = bool(order.tracking_number)

    if payload.status is not None:
        order.status = payload.status
    if payload.tracking_number is not None:
        order.tracking_number = payload.tracking_number

    log_admin_action(
        db, admin.id, "order.update", "order", order_id,
        {"status": payload.status.value if payload.status else None, "tracking_number": payload.tracking_number},
    )
    await db.commit()
    await db.refresh(order, attribute_names=["items"])

    # Notify once: either the status just flipped to `shipped`, or a tracking
    # number was just added/changed on an order that's already `shipped`
    # (covers an admin filling in tracking a bit after marking it shipped).
    newly_shipped = order.status == OrderStatus.shipped and not was_shipped
    tracking_added_while_shipped = order.status == OrderStatus.shipped and not had_tracking and order.tracking_number
    if newly_shipped or tracking_added_while_shipped:
        try:
            await send_shipping_notification_email(db, order)
        except Exception:
            logger.exception("Failed to send shipping notification for order %s", order_id)

    return order


@router.get("/credentials", response_model=list[ApiCredentialOut])
async def list_credentials(db: AsyncSession = Depends(get_db)) -> list[ApiCredential]:
    """Never returns decrypted secrets - just which providers have a stored override and its status."""
    result = await db.scalars(select(ApiCredential))
    return list(result.all())


@router.put("/credentials", response_model=ApiCredentialOut)
async def upsert_credentials(
    payload: ApiCredentialIn, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> ApiCredential:
    cred = await set_provider_credentials(db, payload.provider, payload.payload)
    # Never log the actual secret values, only which provider's credentials changed.
    log_admin_action(db, admin.id, "credentials.upsert", "api_credential", payload.provider)
    await db.commit()
    await db.refresh(cred)
    return cred


@router.delete("/credentials/{provider}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_credentials(
    provider: str, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> None:
    cred = await db.scalar(select(ApiCredential).where(ApiCredential.provider == provider))
    if cred:
        await db.delete(cred)
        log_admin_action(db, admin.id, "credentials.delete", "api_credential", provider)
        await db.commit()


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdateIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
) -> Product:
    stmt = select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    product = await db.scalar(stmt)
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(product, field, value)

    log_admin_action(db, admin.id, "product.update", "product", product_id, {k: str(v) for k, v in changes.items()})
    await db.commit()
    await db.refresh(product, attribute_names=["variants"])
    return product


@router.patch("/products/{product_id}/variants/{variant_id}", response_model=ProductOut)
async def update_variant(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    payload: VariantUpdateIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
) -> Product:
    variant = await db.get(ProductVariant, variant_id)
    if not variant or variant.product_id != product_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Variant not found")

    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(variant, field, value)

    log_admin_action(db, admin.id, "variant.update", "product_variant", variant_id, {k: str(v) for k, v in changes.items()})
    await db.commit()
    stmt = select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    product = await db.scalar(stmt)
    return product


@router.get("/categories", response_model=list[CategoryOut])
async def admin_list_categories(db: AsyncSession = Depends(get_db)) -> list[Category]:
    """Unlike the public /categories endpoint (roots only, for nav), this returns
    every category flat-and-nested so the admin table can list/search all of them."""
    stmt = select(Category).options(category_tree_options())
    result = await db.scalars(stmt)
    return list(result.all())


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
async def create_category(payload: CategoryIn, db: AsyncSession = Depends(get_db)) -> Category:
    slug = payload.slug or slugify(payload.name)
    existing = await db.scalar(select(Category).where(Category.slug == slug))
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A category with that slug already exists")

    category = Category(name=payload.name, slug=slug, parent_id=payload.parent_id)
    db.add(category)
    await db.commit()
    return await db.scalar(select(Category).options(category_tree_options()).where(Category.id == category.id))


@router.patch("/categories/{category_id}", response_model=CategoryOut)
async def update_category(
    category_id: uuid.UUID, payload: CategoryUpdateIn, db: AsyncSession = Depends(get_db)
) -> Category:
    category = await db.get(Category, category_id)
    if not category:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
    if payload.parent_id is not None and payload.parent_id == category_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A category cannot be its own parent")

    if payload.name is not None:
        category.name = payload.name
    if payload.parent_id is not None:
        category.parent_id = payload.parent_id

    await db.commit()
    return await db.scalar(select(Category).options(category_tree_options()).where(Category.id == category_id))


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(category_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> None:
    category = await db.get(Category, category_id)
    if not category:
        return
    try:
        await db.delete(category)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Category is still referenced by subcategories, products, or a pricing rule",
        ) from exc


@router.post("/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_manual_product(payload: ProductCreateIn, db: AsyncSession = Depends(get_db)) -> Product:
    """For products that aren't sourced from any connector (own stock, local
    suppliers, etc.) - cost/sale price are taken as given, no margin is applied."""
    if not payload.variants:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one variant is required")

    skus = [v.sku for v in payload.variants]
    existing = await db.scalars(select(ProductVariant.sku).where(ProductVariant.sku.in_(skus)))
    taken = set(existing.all())
    if taken:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"SKU(s) already in use: {', '.join(sorted(taken))}"
        )

    product = Product(
        external_id=f"manual-{uuid.uuid4().hex[:12]}",
        source=ProductSource.manual,
        title=payload.title,
        description=payload.description,
        brand=payload.brand,
        category_id=payload.category_id,
        status=ProductStatus.active,
    )
    db.add(product)
    await db.flush()

    for v in payload.variants:
        db.add(
            ProductVariant(
                product_id=product.id,
                sku=v.sku,
                size=v.size,
                color=v.color,
                shade=v.shade,
                cost_price=v.cost_price,
                sale_price=v.sale_price,
                stock=v.stock,
                image_url=v.image_url,
                image_urls=v.image_urls,
            )
        )

    await db.commit()
    await db.refresh(product, attribute_names=["variants"])
    return product


@router.post("/orders/{order_id}/retry-fulfillment", response_model=OrderOut)
async def retry_fulfillment(
    order_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> Order:
    """Only re-dispatches items whose LAST attempt genuinely failed
    (fulfillment_dispatched=False) - never touches items that already succeeded,
    so this can't accidentally re-place a real order with a supplier."""
    stmt = select(Order).options(selectinload(Order.items)).where(Order.id == order_id)
    order = await db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if order.status not in (OrderStatus.paid, OrderStatus.processing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Solo se puede reintentar el despacho de pedidos pagados."
        )

    pending_items = [item for item in order.items if not item.fulfillment_dispatched]
    if not pending_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Todos los items de este pedido ya fueron despachados."
        )

    for order_item in pending_items:
        variant = await db.get(ProductVariant, order_item.variant_id)
        product = await db.get(Product, variant.product_id)
        result = await dispatch_order_item(db, product, order, order_item.quantity)
        order_item.fulfillment_dispatched = result.succeeded

    log_admin_action(db, admin.id, "order.retry_fulfillment", "order", order_id, {"items_retried": len(pending_items)})
    await db.commit()
    await db.refresh(order, attribute_names=["items"])
    return order


async def _send_task_with_timeout(task_name: str, timeout_seconds: float = 5.0) -> None:
    """celery_app.send_task() is a blocking call, and against an unreachable
    broker it can hang far longer than its own retry settings suggest (observed:
    100+ seconds on Windows, where a dropped-not-refused connection makes kombu's
    internal retries each pay a full socket timeout). Wrapping it in a hard
    asyncio timeout guarantees this endpoint always responds quickly either way."""
    try:
        await asyncio.wait_for(asyncio.to_thread(celery_app.send_task, task_name), timeout=timeout_seconds)
    except Exception as exc:
        reason = str(exc) or "no se pudo conectar con el broker de tareas (Redis)"
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=f"No se pudo encolar la tarea: {reason}"
        ) from exc


@router.post("/sync/products", status_code=status.HTTP_202_ACCEPTED)
async def trigger_product_sync() -> dict[str, str]:
    await _send_task_with_timeout("app.tasks.sync_products.sync_all_products")
    return {"message": "Sincronización de catálogo encolada"}


@router.post("/sync/stock", status_code=status.HTTP_202_ACCEPTED)
async def trigger_stock_sync() -> dict[str, str]:
    await _send_task_with_timeout("app.tasks.sync_stock.sync_all_stock")
    return {"message": "Sincronización de stock encolada"}


@router.get("/coupons", response_model=list[CouponOut])
async def list_coupons(db: AsyncSession = Depends(get_db)) -> list[Coupon]:
    result = await db.scalars(select(Coupon).order_by(Coupon.created_at.desc()))
    return list(result.all())


@router.post("/coupons", response_model=CouponOut, status_code=status.HTTP_201_CREATED)
async def create_coupon(
    payload: CouponIn, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> Coupon:
    code = payload.code.strip().upper()
    existing = await db.scalar(select(Coupon).where(Coupon.code == code))
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"El código '{code}' ya existe")

    coupon = Coupon(
        code=code,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        min_order_amount=payload.min_order_amount,
        max_uses=payload.max_uses,
        expires_at=payload.expires_at,
        is_active=payload.is_active,
    )
    db.add(coupon)
    await db.flush()
    log_admin_action(db, admin.id, "coupon.create", "coupon", coupon.id, {"code": code})
    await db.commit()
    await db.refresh(coupon)
    return coupon


@router.patch("/coupons/{coupon_id}", response_model=CouponOut)
async def update_coupon(
    coupon_id: uuid.UUID,
    payload: CouponUpdateIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
) -> Coupon:
    coupon = await db.get(Coupon, coupon_id)
    if not coupon:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found")

    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(coupon, field, value)

    log_admin_action(db, admin.id, "coupon.update", "coupon", coupon_id, {k: str(v) for k, v in changes.items()})
    await db.commit()
    await db.refresh(coupon)
    return coupon


@router.delete("/coupons/{coupon_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_coupon(
    coupon_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> None:
    coupon = await db.get(Coupon, coupon_id)
    if coupon:
        await db.delete(coupon)
        log_admin_action(db, admin.id, "coupon.delete", "coupon", coupon_id, {"code": coupon.code})
        await db.commit()


@router.get("/audit-logs", response_model=list[AuditLogOut])
async def list_audit_logs(
    db: AsyncSession = Depends(get_db),
    admin_id: uuid.UUID | None = None,
    action: str | None = None,
    limit: int = 100,
) -> list[AdminAuditLog]:
    stmt = select(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(limit)
    if admin_id:
        stmt = stmt.where(AdminAuditLog.admin_id == admin_id)
    if action:
        stmt = stmt.where(AdminAuditLog.action == action)
    result = await db.scalars(stmt)
    return list(result.all())


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
async def dashboard_summary(days: int = 30, db: AsyncSession = Depends(get_db)) -> DashboardSummaryOut:
    return await get_sales_summary(db, days=days)


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_review(
    review_id: uuid.UUID, db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
) -> None:
    """Moderation - removes a review outright (e.g. spam, abuse). No soft-delete/
    edit history here, matching the scope of everything else in this admin API."""
    review = await db.get(Review, review_id)
    if review:
        await db.delete(review)
        log_admin_action(db, admin.id, "review.delete", "review", review_id, {"product_id": str(review.product_id)})
        await db.commit()


# --- Bulk product catalog actions ------------------------------------------------
# Kept as a standalone block (own function, own imports already merged above) so it
# doesn't collide with other concurrent edits to the products routes above.


@router.post("/products/batch", response_model=ProductBatchResultOut)
async def batch_update_products(
    payload: ProductBatchIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
) -> ProductBatchResultOut:
    """Applies one action to every product in `product_ids` at once.

    activate/deactivate/set_category are plain field updates, applied to every matching
    product in a single transaction. delete mirrors delete_category's referential-integrity
    check (409-if-in-use there; here, skip-and-report instead of failing the whole batch):
    a product with any order history - i.e. any of its variants appears on an OrderItem -
    is left alone and reported back in `blocked` rather than deleted, since deleting it
    would orphan that order's line items.

    Ids that don't match an existing product are reported in `not_found` rather than
    404ing the whole request - a batch action shouldn't fail entirely because one row
    was deleted by someone else a moment earlier. Exactly one audit log entry covers
    the whole batch, not one per product.
    """
    if not payload.product_ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No product ids were given")
    if payload.action == "set_category" and payload.category_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="category_id is required for the set_category action"
        )

    # De-dupe while preserving the caller's order, so results line up predictably.
    ids = list(dict.fromkeys(payload.product_ids))

    result = await db.scalars(select(Product).where(Product.id.in_(ids)))
    products_by_id = {p.id: p for p in result.all()}
    not_found = [pid for pid in ids if pid not in products_by_id]
    found_ids = [pid for pid in ids if pid in products_by_id]

    updated: list[uuid.UUID] = []
    blocked: list[uuid.UUID] = []

    if payload.action == "delete":
        referenced_product_ids: set[uuid.UUID] = set()
        if found_ids:
            ref_stmt = (
                select(ProductVariant.product_id)
                .join(OrderItem, OrderItem.variant_id == ProductVariant.id)
                .where(ProductVariant.product_id.in_(found_ids))
                .distinct()
            )
            referenced_product_ids = set((await db.scalars(ref_stmt)).all())

        for pid in found_ids:
            if pid in referenced_product_ids:
                blocked.append(pid)
                continue
            await db.delete(products_by_id[pid])
            updated.append(pid)
    else:
        for pid in found_ids:
            product = products_by_id[pid]
            if payload.action == "activate":
                product.status = ProductStatus.active
            elif payload.action == "deactivate":
                product.status = ProductStatus.inactive
            elif payload.action == "set_category":
                product.category_id = payload.category_id
            updated.append(pid)

    log_admin_action(
        db,
        admin.id,
        f"product.batch_{payload.action}",
        "product",
        None,
        {
            "product_ids": [str(pid) for pid in ids],
            "updated": [str(pid) for pid in updated],
            "not_found": [str(pid) for pid in not_found],
            "blocked": [str(pid) for pid in blocked],
            "category_id": str(payload.category_id) if payload.action == "set_category" else None,
        },
    )
    await db.commit()

    return ProductBatchResultOut(updated=updated, not_found=not_found, blocked=blocked)
