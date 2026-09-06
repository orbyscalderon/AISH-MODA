import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_admin
from app.connectors.registry import get_connector
from app.db.session import get_db
from app.models.api_credential import ApiCredential
from app.models.api_sync_log import ApiSyncLog
from app.models.category import Category, category_tree_options
from app.models.order import Order
from app.models.pricing_rule import PricingRule
from app.models.product import Product, ProductSource, ProductVariant
from app.schemas.admin import (
    AdminOrderUpdateIn,
    ApiCredentialIn,
    ApiCredentialOut,
    ApiSyncLogOut,
    CategoryIn,
    CategoryUpdateIn,
    ImportProductIn,
    PricingRuleIn,
    PricingRuleOut,
    ProductUpdateIn,
    SearchResultOut,
    VariantUpdateIn,
)
from app.schemas.category import CategoryOut
from app.schemas.order import OrderOut
from app.schemas.product import ProductOut
from app.services.catalog import slugify, upsert_product
from app.services.credentials import get_provider_credentials, set_provider_credentials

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
async def upsert_pricing_rule(payload: PricingRuleIn, db: AsyncSession = Depends(get_db)) -> PricingRule:
    rule = await db.scalar(select(PricingRule).where(PricingRule.category_id == payload.category_id))
    if rule:
        rule.margin_percent = payload.margin_percent
    else:
        rule = PricingRule(category_id=payload.category_id, margin_percent=payload.margin_percent)
        db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return rule


@router.delete("/pricing-rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pricing_rule(rule_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> None:
    rule = await db.get(PricingRule, rule_id)
    if rule:
        await db.delete(rule)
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
    order_id: uuid.UUID, payload: AdminOrderUpdateIn, db: AsyncSession = Depends(get_db)
) -> Order:
    order = await db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if payload.status is not None:
        order.status = payload.status
    if payload.tracking_number is not None:
        order.tracking_number = payload.tracking_number
    await db.commit()
    await db.refresh(order, attribute_names=["items"])
    return order


@router.get("/credentials", response_model=list[ApiCredentialOut])
async def list_credentials(db: AsyncSession = Depends(get_db)) -> list[ApiCredential]:
    """Never returns decrypted secrets - just which providers have a stored override and its status."""
    result = await db.scalars(select(ApiCredential))
    return list(result.all())


@router.put("/credentials", response_model=ApiCredentialOut)
async def upsert_credentials(payload: ApiCredentialIn, db: AsyncSession = Depends(get_db)) -> ApiCredential:
    cred = await set_provider_credentials(db, payload.provider, payload.payload)
    await db.commit()
    await db.refresh(cred)
    return cred


@router.delete("/credentials/{provider}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_credentials(provider: str, db: AsyncSession = Depends(get_db)) -> None:
    cred = await db.scalar(select(ApiCredential).where(ApiCredential.provider == provider))
    if cred:
        await db.delete(cred)
        await db.commit()


@router.patch("/products/{product_id}", response_model=ProductOut)
async def update_product(
    product_id: uuid.UUID, payload: ProductUpdateIn, db: AsyncSession = Depends(get_db)
) -> Product:
    stmt = select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    product = await db.scalar(stmt)
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(product, field, value)

    await db.commit()
    await db.refresh(product, attribute_names=["variants"])
    return product


@router.patch("/products/{product_id}/variants/{variant_id}", response_model=ProductOut)
async def update_variant(
    product_id: uuid.UUID, variant_id: uuid.UUID, payload: VariantUpdateIn, db: AsyncSession = Depends(get_db)
) -> Product:
    variant = await db.get(ProductVariant, variant_id)
    if not variant or variant.product_id != product_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Variant not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(variant, field, value)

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
