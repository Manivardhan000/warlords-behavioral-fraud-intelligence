from collections.abc import Callable

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import CustomerProfile, User
from app.security import decode_access_token


def _unauthorized(detail: str = "Authentication required") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
    session: str | None = Cookie(default=None, alias=settings.cookie_name),
) -> User:
    token = session
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth[7:]
    if not token:
        raise _unauthorized()
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        raise _unauthorized("Session expired or invalid")
    user = db.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        raise _unauthorized("Account is inactive")
    return user


def get_current_customer(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> CustomerProfile:
    if user.role.name != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    profile = db.scalar(select(CustomerProfile).where(CustomerProfile.user_id == user.id))
    if not profile:
        raise HTTPException(status_code=404, detail="Customer profile not found")
    return profile


def require_roles(*roles: str) -> Callable[..., User]:
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role.name not in roles:
            raise HTTPException(status_code=403, detail="You do not have permission for this action")
        return user

    return dependency


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""


admin_only = require_roles("admin")
employee_only = require_roles("employee")
manager_only = require_roles("manager")
staff_only = require_roles("employee", "admin")
