from typing import Annotated

from fastapi import Depends, HTTPException, status

from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth

from firebase_client import firebase_app

bearer = HTTPBearer(auto_error=False)

def get_current_user(
        credentials: Annotated[
            HTTPAuthorizationCredentials | None, 
            Depends(bearer)],
) -> dict:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in to countinue.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        return auth.verify_id_token(
            credentials.credentials, 
            app=firebase_app,
            check_revoked=True,
        )
    except (
        auth.InvalidIdTokenError,
        auth.RevokedIdTokenError,
        auth.UserDisabledError,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session is invalid or expired. Sign in again to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None