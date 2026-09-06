"""Creates a user with is_admin=True, or promotes an existing one.

Usage (inside the backend container or venv):
    python -m scripts.create_admin admin@example.com "a-strong-password"
"""

import asyncio
import sys

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.user import User


async def create_or_promote_admin(email: str, password: str) -> None:
    async with AsyncSessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email))
        if user:
            user.is_admin = True
            user.is_verified = True
        else:
            # Created directly by whoever runs this script - already a trusted
            # action, so skip the email-confirmation step public registration needs.
            user = User(email=email, hashed_password=hash_password(password), is_admin=True, is_verified=True)
            db.add(user)
        await db.commit()
        print(f"Admin ready: {email}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    asyncio.run(create_or_promote_admin(sys.argv[1], sys.argv[2]))
