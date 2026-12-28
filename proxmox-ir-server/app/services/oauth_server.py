from __future__ import annotations
import base64
import hashlib
import hmac
import os
import secrets
import time
import jwt
from app.core.db import Database


class OAuthService:
    """Hardened OAuth 2.0 Authorization Code + S256 PKCE + rotating refresh tokens for Google Home."""

    def __init__(self, db: Database):
        self.db = db
        self.project_id = os.getenv("GOOGLE_PROJECT_ID", "").strip()
        self.client_id = os.getenv("OAUTH_CLIENT_ID", "").strip()
        self.client_secret = os.getenv("OAUTH_CLIENT_SECRET", "").strip()
        self.jwt_secret = os.getenv("JWT_SECRET", "").strip() or secrets.token_hex(32)
        self.admin_password = os.getenv("ADMIN_PASSWORD", "").strip()

    def allowed_redirect_uris(self) -> set[str]:
        uris = {
            "https://oauth-redirect.googleusercontent.com/r/" + self.project_id,
            "https://oauth-redirect-sandbox.googleusercontent.com/r/" + self.project_id,
        }
        return {u for u in uris if self.project_id}

    def is_redirect_allowed(self, redirect_uri: str) -> bool:
        if not self.project_id:
            return redirect_uri.startswith("https://oauth-redirect.googleusercontent.com/r/")
        return redirect_uri in self.allowed_redirect_uris()

    def verify_admin_password(self, provided: str) -> bool:
        if not self.admin_password:
            return False
        return hmac.compare_digest(provided.encode("utf-8"), self.admin_password.encode("utf-8"))

    def verify_client(self, client_id: str, client_secret: str) -> bool:
        if not self.client_id or not self.client_secret:
            return False
        return hmac.compare_digest(client_id, self.client_id) and hmac.compare_digest(
            client_secret, self.client_secret
        )

    def create_auth_code(
        self,
        client_id: str,
        redirect_uri: str,
        code_challenge: str | None = None,
        code_challenge_method: str | None = None,
        subject: str = "admin",
    ) -> str:
        code = secrets.token_urlsafe(32)
        self.db.save_oauth_code(code, client_id, redirect_uri, code_challenge, code_challenge_method, subject=subject)
        return code

    @staticmethod
    def _verify_pkce(code_verifier: str | None, challenge: str | None, method: str | None) -> bool:
        if not challenge:
            return True
        if not code_verifier:
            return False
        if (method or "S256").upper() == "S256":
            digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
            computed = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
            return hmac.compare_digest(computed, challenge)
        return hmac.compare_digest(code_verifier, challenge)

    def issue_tokens(self, user_id: str, client_id: str) -> dict[str, str | int]:
        refresh_token = secrets.token_urlsafe(40)
        now = int(time.time())
        access_token = jwt.encode(
            {"sub": user_id, "aud": client_id, "iat": now, "exp": now + 3600, "scope": "smart_home", "link": hashlib.sha256(refresh_token.encode()).hexdigest()},
            self.jwt_secret,
            algorithm="HS256",
        )
        self.db.store_refresh_token(refresh_token, user_id, client_id)
        return {
            "token_type": "Bearer",
            "access_token": access_token,
            "refresh_token": refresh_token,
            "expires_in": 3600,
        }

    def exchange_code(
        self,
        code: str,
        client_id: str,
        client_secret: str,
        redirect_uri: str,
        code_verifier: str | None = None,
    ) -> dict[str, str | int]:
        if not self.verify_client(client_id, client_secret):
            raise PermissionError("Invalid client credentials.")
        record = self.db.consume_oauth_code(code)
        if not record:
            raise PermissionError("Authorization code is invalid or expired.")
        if record["client_id"] != client_id or record["redirect_uri"] != redirect_uri:
            raise PermissionError("OAuth client or redirect URI mismatch.")
        if not self._verify_pkce(code_verifier, record.get("code_challenge"), record.get("code_challenge_method")):
            raise PermissionError("PKCE verification failed.")
        if not record["subject"]: raise PermissionError("Relink account")
        return self.issue_tokens(record["subject"], client_id)

    def refresh(self, refresh_token: str, client_id: str, client_secret: str) -> dict[str, str | int]:
        if not self.verify_client(client_id, client_secret):
            raise PermissionError("Invalid client credentials.")
        new_refresh = secrets.token_urlsafe(40)
        user_id = self.db.rotate_refresh_token(refresh_token, new_refresh, client_id)
        if not user_id:
            raise PermissionError("Refresh token is invalid, expired, or reused.")
        now = int(time.time())
        access_token = jwt.encode(
            {"sub": user_id, "aud": client_id, "iat": now, "exp": now + 3600, "scope": "smart_home", "link": hashlib.sha256(new_refresh.encode()).hexdigest()},
            self.jwt_secret,
            algorithm="HS256",
        )
        return {
            "token_type": "Bearer",
            "access_token": access_token,
            "refresh_token": new_refresh,
            "expires_in": 3600,
        }

    def verify_bearer(self, auth_header: str | None) -> str:
        if not auth_header or not auth_header.startswith("Bearer "):
            raise PermissionError("Missing Bearer authorization header.")
        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = jwt.decode(
                token,
                self.jwt_secret,
                algorithms=["HS256"],
                audience=self.client_id, options={"require": ["exp","iat","aud","sub"]},
            )
            if payload.get("scope") != "smart_home": raise PermissionError("Invalid scope")
            if not self.db.active_link(payload.get("link"), payload["sub"]): raise PermissionError("Inactive account link")
            return str(payload["sub"])
        except jwt.PyJWTError as exc:
            raise PermissionError(f"Invalid access token: {exc}") from exc
