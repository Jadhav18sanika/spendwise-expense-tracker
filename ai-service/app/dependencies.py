from fastapi import Header, HTTPException, status
from app.config import settings


def verify_internal_key(x_internal_key: str | None = Header(default=None)):
    if not x_internal_key or x_internal_key != settings.internal_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Internal-Key header",
        )
