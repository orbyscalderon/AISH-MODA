from fastapi import APIRouter

from app.api.v1.endpoints import admin, auth, cart, categories, contact, integrations, newsletter, orders, products, wishlist

api_router = APIRouter()

api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(products.router, prefix="/products", tags=["products"])
api_router.include_router(categories.router, prefix="/categories", tags=["categories"])
api_router.include_router(cart.router, prefix="/cart", tags=["cart"])
api_router.include_router(orders.router, prefix="/orders", tags=["orders"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(wishlist.router, prefix="/wishlist", tags=["wishlist"])
api_router.include_router(contact.router, prefix="/contact", tags=["contact"])
api_router.include_router(newsletter.router, prefix="/newsletter", tags=["newsletter"])
# Not under /admin on purpose: the callback endpoint has to be reachable with no
# JWT (it's AliExpress's own browser redirect), so it can't sit behind that
# router's blanket get_current_admin dependency - see integrations.py for the
# per-endpoint auth split instead.
api_router.include_router(integrations.router, prefix="/integrations", tags=["integrations"])
