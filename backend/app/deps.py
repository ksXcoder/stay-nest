"""Shared FastAPI dependencies: current user and role checks."""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from . import models
from .database import get_db
from .security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)


def _user_from_credentials(
    credentials: HTTPAuthorizationCredentials | None, db: Session
) -> models.User | None:
    if credentials is None:
        return None
    payload = decode_access_token(credentials.credentials)
    if payload is None:
        return None
    try:
        user_id = int(payload.get("sub", ""))
    except (TypeError, ValueError):
        return None
    user = db.get(models.User, user_id)
    if user is None or not user.is_active:
        return None
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User | None:
    return _user_from_credentials(credentials, db)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    user = _user_from_credentials(credentials, db)
    if user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Your session has expired or is invalid. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_roles(*roles: models.Role):
    allowed = {r.value for r in roles}

    def dependency(user: models.User = Depends(get_current_user)) -> models.User:
        # The role always comes from the database, never from the token.
        if user.role not in allowed:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "You do not have permission to do that."
            )
        return user

    return dependency


require_student = require_roles(models.Role.STUDENT)
require_owner = require_roles(models.Role.OWNER)
require_admin = require_roles(models.Role.ADMIN)
require_student_or_owner = require_roles(models.Role.STUDENT, models.Role.OWNER)
