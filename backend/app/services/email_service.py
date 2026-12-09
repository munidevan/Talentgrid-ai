"""Official Google Gmail API OAuth 2.0 Email Service (zero SMTP)."""

from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import secrets
from typing import Any, Dict, Tuple

from cryptography.fernet import Fernet, InvalidToken
from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from app.core.config import get_settings
from app.db.database import get_database

GMAIL_SEND_SCOPE = ["https://www.googleapis.com/auth/gmail.send"]
GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth"
GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token"
OAUTH_TOKEN_RECORD_ID = "gmail_sender_oauth"


class EmailConfigurationError(RuntimeError):
    """Raised when Google Gmail OAuth client credentials or sender config are missing."""


class EmailDeliveryError(RuntimeError):
    """Raised when Gmail API token refresh or message delivery fails."""


def _fernet() -> Fernet:
    settings = get_settings()
    key_bytes = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(key_bytes))


def _encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("utf-8")


def _decrypt_secret(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise EmailDeliveryError("Stored Gmail OAuth token could not be decrypted. Please re-authorize Gmail.") from exc


def _build_client_config() -> Dict[str, Any]:
    settings = get_settings()
    missing = []
    if not settings.GOOGLE_CLIENT_ID.strip():
        missing.append("GOOGLE_CLIENT_ID")
    if not settings.GOOGLE_CLIENT_SECRET.strip():
        missing.append("GOOGLE_CLIENT_SECRET")
    if not settings.GOOGLE_REDIRECT_URI.strip():
        missing.append("GOOGLE_REDIRECT_URI")
    if missing:
        raise EmailConfigurationError(
            f"Google Gmail OAuth is not configured. Missing environment variable(s): {', '.join(missing)}."
        )
    return {
        "web": {
            "client_id": settings.GOOGLE_CLIENT_ID.strip(),
            "client_secret": settings.GOOGLE_CLIENT_SECRET.strip(),
            "auth_uri": GOOGLE_AUTH_URI,
            "token_uri": GOOGLE_TOKEN_URI,
            "redirect_uris": [settings.GOOGLE_REDIRECT_URI.strip()],
        }
    }


def create_gmail_authorization_url() -> Tuple[str, str]:
    """Build Google OAuth 2.0 consent URL requesting only gmail.send and offline refresh token."""
    settings = get_settings()
    client_config = _build_client_config()
    flow = Flow.from_client_config(
        client_config,
        scopes=GMAIL_SEND_SCOPE,
        redirect_uri=settings.GOOGLE_REDIRECT_URI.strip(),
    )
    state = secrets.token_urlsafe(32)
    auth_url, returned_state = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
        state=state,
    )

    db = get_database()
    now = datetime.now(timezone.utc)
    db["oauth_tokens"].delete_many({"purpose": "gmail_oauth_state"})
    db["oauth_tokens"].insert_one(
        {
            "id": f"state:{returned_state}",
            "purpose": "gmail_oauth_state",
            "state": returned_state,
            "consumed": False,
            "expires_at": (now + timedelta(minutes=10)).isoformat(),
            "created_at": now.isoformat(),
        }
    )
    return auth_url, returned_state


def complete_gmail_oauth_callback(*, code: str, state: str) -> Dict[str, Any]:
    """Validate OAuth state, exchange authorization code, and store encrypted refresh token."""
    settings = get_settings()
    db = get_database()
    now = datetime.now(timezone.utc)

    state_doc = db["oauth_tokens"].find_one(
        {"purpose": "gmail_oauth_state", "state": state, "consumed": False}
    )
    if not state_doc:
        raise EmailDeliveryError("Invalid or already used OAuth state parameter. Restart authorization.")

    expires_at = datetime.fromisoformat(state_doc["expires_at"])
    db["oauth_tokens"].update_one({"id": state_doc["id"]}, {"$set": {"consumed": True}})
    if now > expires_at:
        raise EmailDeliveryError("OAuth authorization session expired. Please authorize again.")

    client_config = _build_client_config()
    flow = Flow.from_client_config(
        client_config,
        scopes=GMAIL_SEND_SCOPE,
        state=state,
        redirect_uri=settings.GOOGLE_REDIRECT_URI.strip(),
    )
    try:
        flow.fetch_token(code=code)
    except Exception as exc:
        raise EmailDeliveryError(f"Failed to exchange Google OAuth authorization code: {exc}") from exc

    creds = flow.credentials
    refresh_token = creds.refresh_token or ""
    if not refresh_token:
        existing = db["oauth_tokens"].find_one({"id": OAUTH_TOKEN_RECORD_ID})
        if existing and existing.get("encrypted_refresh_token"):
            refresh_token = _decrypt_secret(existing["encrypted_refresh_token"])
        elif settings.GOOGLE_REFRESH_TOKEN.strip():
            refresh_token = settings.GOOGLE_REFRESH_TOKEN.strip()

    if not refresh_token:
        raise EmailDeliveryError(
            "Google did not return a refresh token. Revoke app access in Google Account permissions and re-authorize with prompt=consent."
        )

    db["oauth_tokens"].update_one(
        {"id": OAUTH_TOKEN_RECORD_ID},
        {
            "$set": {
                "id": OAUTH_TOKEN_RECORD_ID,
                "purpose": "gmail_sender_token",
                "encrypted_refresh_token": _encrypt_secret(refresh_token),
                "sender_email": settings.GMAIL_SENDER_EMAIL.strip(),
                "scopes": list(creds.scopes or GMAIL_SEND_SCOPE),
                "updated_at": now.isoformat(),
            }
        },
        upsert=True,
    )
    return {
        "authorized": True,
        "sender_email": settings.GMAIL_SENDER_EMAIL.strip(),
        "scopes": list(creds.scopes or GMAIL_SEND_SCOPE),
    }


def _get_stored_refresh_token() -> str:
    settings = get_settings()
    db = get_database()
    rec = db["oauth_tokens"].find_one({"id": OAUTH_TOKEN_RECORD_ID})
    if rec and rec.get("encrypted_refresh_token"):
        return _decrypt_secret(rec["encrypted_refresh_token"])
    if settings.GOOGLE_REFRESH_TOKEN.strip():
        return settings.GOOGLE_REFRESH_TOKEN.strip()
    raise EmailConfigurationError(
        "Gmail sender is not authorized yet. Visit GET /api/v1/auth/gmail/authorize to authorize your Gmail account."
    )


def get_gmail_status() -> Dict[str, Any]:
    settings = get_settings()
    client_configured = bool(
        settings.GOOGLE_CLIENT_ID.strip()
        and settings.GOOGLE_CLIENT_SECRET.strip()
        and settings.GOOGLE_REDIRECT_URI.strip()
    )
    db = get_database()
    rec = db["oauth_tokens"].find_one({"id": OAUTH_TOKEN_RECORD_ID})
    has_refresh_token = bool((rec and rec.get("encrypted_refresh_token")) or settings.GOOGLE_REFRESH_TOKEN.strip())
    return {
        "client_configured": client_configured,
        "authorized": client_configured and has_refresh_token,
        "sender_email": settings.GMAIL_SENDER_EMAIL.strip() or None,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI.strip(),
        "scope": GMAIL_SEND_SCOPE[0],
    }


def _get_valid_gmail_credentials() -> Credentials:
    settings = get_settings()
    _build_client_config()
    refresh_token = _get_stored_refresh_token()

    creds = Credentials(
        token=None,
        refresh_token=refresh_token,
        token_uri=GOOGLE_TOKEN_URI,
        client_id=settings.GOOGLE_CLIENT_ID.strip(),
        client_secret=settings.GOOGLE_CLIENT_SECRET.strip(),
        scopes=GMAIL_SEND_SCOPE,
    )
    try:
        creds.refresh(GoogleAuthRequest())
    except RefreshError as exc:
        raise EmailDeliveryError(
            "Gmail OAuth token expired or was revoked. Re-authorize via /api/v1/auth/gmail/authorize."
        ) from exc
    except Exception as exc:
        raise EmailDeliveryError(f"Failed to refresh Gmail OAuth access token: {exc}") from exc
    return creds


def send_email(*, to_email: str, subject: str, text_body: str, html_body: str) -> str:
    """Build a MIME message, base64url encode it, and send via Gmail API users.messages.send."""
    settings = get_settings()
    creds = _get_valid_gmail_credentials()

    sender_email = settings.GMAIL_SENDER_EMAIL.strip()
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["To"] = to_email
    if sender_email:
        msg["From"] = f"{settings.EMAIL_FROM_NAME} <{sender_email}>"
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    raw_message = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")

    try:
        service = build("gmail", "v1", credentials=creds, cache_discovery=False)
        result = service.users().messages().send(userId="me", body={"raw": raw_message}).execute()
    except HttpError as exc:
        raise EmailDeliveryError(f"Gmail API rejected message send: {exc}") from exc
    except Exception as exc:
        raise EmailDeliveryError(f"Gmail API send failure: {exc}") from exc

    message_id = result.get("id") if isinstance(result, dict) else None
    if not message_id:
        raise EmailDeliveryError("Gmail API did not return a message ID confirming delivery.")
    return str(message_id)


def _is_gmail_configured() -> bool:
    settings = get_settings()
    if not (
        settings.GOOGLE_CLIENT_ID.strip()
        and settings.GOOGLE_CLIENT_SECRET.strip()
        and settings.GOOGLE_REDIRECT_URI.strip()
    ):
        return False
    db = get_database()
    rec = db["oauth_tokens"].find_one({"id": OAUTH_TOKEN_RECORD_ID})
    return bool((rec and rec.get("encrypted_refresh_token")) or settings.GOOGLE_REFRESH_TOKEN.strip())


def _is_dev_mode() -> bool:
    settings = get_settings()
    return (settings.APP_ENV or "development").strip().lower() == "development"


def _print_dev_otp(*, purpose: str, to_email: str, otp_code: str, expires_minutes: int) -> str:
    banner = "=" * 64
    print(
        f"\n{banner}\n"
        f"[HIRERANK DEV OTP] Purpose: {purpose}\n"
        f"[HIRERANK DEV OTP] Email:   {to_email}\n"
        f"[HIRERANK DEV OTP] OTP:     {otp_code} (expires in {expires_minutes} minutes)\n"
        f"{banner}\n",
        flush=True,
    )
    return "dev-terminal-otp"


def send_verification_otp_email(*, to_email: str, full_name: str, otp_code: str, expires_minutes: int = 5) -> str:
    if _is_dev_mode() and not _is_gmail_configured():
        return _print_dev_otp(
            purpose="email_verification",
            to_email=to_email,
            otp_code=otp_code,
            expires_minutes=expires_minutes,
        )

    subject = "HireRank AI — Verify Your Email Address"
    text_body = (
        f"Hello {full_name},\n\n"
        f"Your HireRank AI email verification code is: {otp_code}\n\n"
        f"This code expires in {expires_minutes} minutes. Do not share it with anyone.\n\n"
        f"If you did not create an account on HireRank AI, you can safely ignore this email."
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Verify your HireRank AI email</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#475569;">Hello {full_name}, use the 6-digit verification code below to activate your account:</p>
      <div style="margin:20px 0;padding:16px;text-align:center;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;font-size:28px;font-weight:700;letter-spacing:8px;color:#1d4ed8;">
        {otp_code}
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#64748b;">This code expires in <strong>{expires_minutes} minutes</strong>.</p>
      <p style="margin:0;font-size:12px;color:#94a3b8;">If you did not request this verification, please ignore this email.</p>
    </div>
    """
    return send_email(to_email=to_email, subject=subject, text_body=text_body, html_body=html_body)


def send_password_reset_otp_email(*, to_email: str, full_name: str, otp_code: str, expires_minutes: int = 5) -> str:
    if _is_dev_mode() and not _is_gmail_configured():
        return _print_dev_otp(
            purpose="password_reset",
            to_email=to_email,
            otp_code=otp_code,
            expires_minutes=expires_minutes,
        )

    subject = "HireRank AI — Password Reset Verification Code"
    text_body = (
        f"Hello {full_name},\n\n"
        f"Your HireRank AI password reset code is: {otp_code}\n\n"
        f"This code expires in {expires_minutes} minutes.\n\n"
        f"If you did not request a password reset, please ignore this email."
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Reset your HireRank AI password</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#475569;">Hello {full_name}, enter this 6-digit code to reset your password:</p>
      <div style="margin:20px 0;padding:16px;text-align:center;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;font-size:28px;font-weight:700;letter-spacing:8px;color:#1d4ed8;">
        {otp_code}
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#64748b;">This code expires in <strong>{expires_minutes} minutes</strong>.</p>
      <p style="margin:0;font-size:12px;color:#94a3b8;">If you did not request a password reset, no action is needed.</p>
    </div>
    """
    return send_email(to_email=to_email, subject=subject, text_body=text_body, html_body=html_body)
