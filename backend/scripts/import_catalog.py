"""Llena la tienda con productos reales de Shein (Otapi Shein en RapidAPI).

Busca cada palabra clave, trae el detalle completo de los mejores resultados
(galería, tallas, colores) y los guarda en la categoría indicada, con el mismo
cálculo de precio/margen que la importación del panel admin. Si el producto
ya existe, lo actualiza (no duplica).

Uso (desde backend/):
    .venv/Scripts/python.exe -m scripts.import_catalog                 # 6 por palabra clave
    .venv/Scripts/python.exe -m scripts.import_catalog --per-keyword 3
    .venv/Scripts/python.exe -m scripts.import_catalog --dry-run       # solo lista lo que importaría

Requiere RAPIDAPI_KEY con una suscripción activa a "Otapi Shein" en RapidAPI.
"""
from __future__ import annotations

import argparse
import asyncio
import sys

import app.db.base_all  # noqa: F401  registra todos los modelos
from app.connectors.otapi_shein import OtapiSheinConnector
from app.db.session import AsyncSessionLocal
from app.models.api_sync_log import ApiSyncLog
from app.services.catalog import upsert_product
from app.services.credentials import get_provider_credentials

# Ruta de categoría -> palabras clave de búsqueda (en inglés: el catálogo de Otapi es en inglés).
CATALOG_PLAN: dict[tuple[str, ...], list[str]] = {
    ("Moda Femenina", "Vestidos", "Vestidos Casuales"): ["casual summer dress", "floral midi dress"],
    ("Moda Femenina", "Vestidos", "Vestidos de Noche"): ["evening party dress", "satin bodycon dress"],
    ("Moda Femenina", "Blusas y Tops"): ["women blouse", "women crop top"],
    ("Moda Femenina", "Pantalones y Faldas"): ["women wide leg pants", "women midi skirt"],
    ("Moda Femenina", "Conjuntos"): ["women two piece set"],
    ("Belleza", "Maquillaje", "Labiales"): ["lipstick set", "lip gloss"],
    ("Belleza", "Maquillaje"): ["eyeshadow palette", "makeup brush set"],
    ("Accesorios", "Bolsos"): ["women shoulder bag", "women tote bag"],
    ("Accesorios", "Joyería"): ["women necklace", "women earrings set"],
}


async def run(per_keyword: int, dry_run: bool) -> int:
    async with AsyncSessionLocal() as db:
        credentials = await get_provider_credentials(db, "shein")
    connector = OtapiSheinConnector(credentials)
    imported = skipped = failed = 0
    try:
        for category_path, keywords in CATALOG_PLAN.items():
            label = " > ".join(category_path)
            for keyword in keywords:
                try:
                    results = await connector.search_products(keyword)
                except Exception as exc:  # 403 sin suscripción, cuota agotada, etc.
                    print(f"\nERROR buscando '{keyword}': {exc}", file=sys.stderr)
                    if "403" in str(exc) or "not subscribed" in str(exc).lower():
                        print(
                            "La clave RAPIDAPI_KEY no está suscrita a Otapi Shein. "
                            "Suscríbete en rapidapi.com y vuelve a correr el script.",
                            file=sys.stderr,
                        )
                        return 1
                    failed += 1
                    continue

                print(f"\n[{label}] '{keyword}': {len(results)} resultados")
                for item in results[:per_keyword]:
                    if dry_run:
                        print(f"  - {item.external_id}  {item.title[:70]}")
                        continue
                    try:
                        normalized = await connector.get_product_detail(item.external_id)
                    except Exception as exc:
                        print(f"  x {item.external_id}: {exc}")
                        failed += 1
                        continue
                    if not normalized.variants or not any(v.image_url for v in normalized.variants):
                        print(f"  - omitido (sin variantes/imágenes): {normalized.title[:60]}")
                        skipped += 1
                        continue
                    normalized.category_path = list(category_path)
                    async with AsyncSessionLocal() as db:
                        product = await upsert_product(db, normalized)
                        db.add(ApiSyncLog(provider="shein", action="import", status="success", message=product.title[:2000]))
                        await db.commit()
                    imported += 1
                    print(f"  + {product.title[:70]}")
    finally:
        await connector.aclose()

    print(f"\nListo: {imported} importados, {skipped} omitidos, {failed} con error.")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Importa catálogo de Shein por categoría.")
    parser.add_argument("--per-keyword", type=int, default=6, help="productos por palabra clave (default 6)")
    parser.add_argument("--dry-run", action="store_true", help="solo buscar y listar, sin guardar")
    args = parser.parse_args()
    sys.exit(asyncio.run(run(args.per_keyword, args.dry_run)))


if __name__ == "__main__":
    main()
