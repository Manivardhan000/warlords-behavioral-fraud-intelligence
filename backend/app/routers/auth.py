from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import client_ip, get_current_user
from app.models import User
from app.schemas import LoginRequest
from app.security import (
    clear_session_cookie,
    create_access_token,
    login_limiter,
    set_session_cookie,
    verify_password,
)
from app.serializers import user_out

router = APIRouter(prefix="/api/auth", tags=["auth"])

PORTAL_ROLE = {
    "admin": "admin",
    "employee": "employee",
    "manager": "manager",
    "customer": "customer",
}


@router.post("/login")
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = client_ip(request)
    key = f"{ip}:{body.username.lower()}"
    if not login_limiter.check(key):
        raise HTTPException(status_code=429, detail="Too many login attempts. Try again in a few minutes.")

    user = db.scalar(select(User).where(User.username == body.username))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been deactivated")
    if body.portal and PORTAL_ROLE[body.portal] != user.role.name:
        raise HTTPException(
            status_code=403,
            detail=f"This account is not authorized for the {body.portal} portal",
        )

    login_limiter.reset(key)
    user.last_login_at = datetime.now(timezone.utc)
    token = create_access_token(user.id, user.role.name)
    set_session_cookie(response, token)
    db.commit()
    payload = user_out(user)
    payload["portal"] = user.role.name
    return payload


@router.post("/logout")
def logout(response: Response, user: User = Depends(get_current_user)):
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    payload = user_out(user)
    if user.role.name == "customer" and user.customer_profile:
        payload["customer_profile_id"] = user.customer_profile.id
        payload["customer_ref"] = user.customer_profile.customer_ref
    return payload
