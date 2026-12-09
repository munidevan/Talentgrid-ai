"""Secure 6-digit OTP generation, HMAC hashing, cooldown, expiry, and attempt limiting."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Literal, Tuple
import uuid

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.db.database import get_database

OTPPurpose = Literal["email_verification", "password_reset"]


def _hash_otp(email: str, purpose: OTPPurpose, otp: str) -> str:
    settings = get_settings()
    msg = f"{email.lower().strip()}:{purpose}:{otp.strip()}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def generate_and_store_otp(email: str, purpose: OTPPurpose, enforce_cooldown: bool = True) -> Tuple[str, int]:
    """Generate a 6-digit OTP, enforce resend cooldown, and store only its HMAC hash."""
    settings = get_settings()
    db = get_database()
    email_norm = email.lower().strip()
    now = datetime.now(timezone.utc)

    existing = db["email_otps"].find_one(
        {"email": email_norm, "purpose": purpose, "consumed": False}
    )
    if enforce_cooldown and existing and existing.get("cooldown_until"):
        cooldown_dt = datetime.fromisoformat(existing["cooldown_until"])
        if now < cooldown_dt:
            remaining = max(1, int((cooldown_dt - now).total_seconds()))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {remaining} seconds before requesting a new OTP.",
            )

    # Invalidate previous unconsumed OTPs for this email + purpose
    db["email_otps"].delete_many({"email": email_norm, "purpose": purpose, "consumed": False})

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES)
    cooldown_until = now + timedelta(seconds=settings.OTP_RESEND_COOLDOWN_SECONDS)

    doc = {
        "id": str(uuid.uuid4()),
        "email": email_norm,
        "purpose": purpose,
        "otp_hash": _hash_otp(email_norm, purpose, otp_code),
        "attempts": 0,
        "max_attempts": settings.OTP_MAX_ATTEMPTS,
        "consumed": False,
        "expires_at": expires_at.isoformat(),
        "cooldown_until": cooldown_until.isoformat(),
        "created_at": now.isoformat(),
    }
    db["email_otps"].insert_one(doc)
    return otp_code, settings.OTP_RESEND_COOLDOWN_SECONDS


def verify_stored_otp(email: str, purpose: OTPPurpose, otp_code: str) -> None:
    """Verify OTP against stored hash, checking expiry and max attempts."""
    db = get_database()
    email_norm = email.lower().strip()
    now = datetime.now(timezone.utc)

    record = db["email_otps"].find_one(
        {"email": email_norm, "purpose": purpose, "consumed": False}
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active OTP found. Please request a new OTP.",
        )

    expires_at = datetime.fromisoformat(record["expires_at"])
    if now > expires_at:
        db["email_otps"].update_one({"id": record["id"]}, {"$set": {"consumed": True}})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP has expired after 5 minutes. Please request a new OTP.",
        )

    attempts = int(record.get("attempts", 0))
    max_attempts = int(record.get("max_attempts", 5))
    if attempts >= max_attempts:
        db["email_otps"].update_one({"id": record["id"]}, {"$set": {"consumed": True}})
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect OTP attempts. Please request a new OTP.",
        )

    expected_hash = record["otp_hash"]
    candidate_hash = _hash_otp(email_norm, purpose, otp_code)
    if not hmac.compare_digest(expected_hash, candidate_hash):
        new_attempts = attempts + 1
        updates = {"attempts": new_attempts}
        if new_attempts >= max_attempts:
            updates["consumed"] = True
        db["email_otps"].update_one({"id": record["id"]}, {"$set": updates})
        remaining = max(0, max_attempts - new_attempts)
        if remaining == 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Maximum OTP attempts exceeded. Please request a new OTP.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid OTP code. {remaining} attempt(s) remaining.",
        )

    db["email_otps"].update_one(
        {"id": record["id"]},
        {"$set": {"consumed": True, "verified_at": now.isoformat()}},
    )


def issue_verified_reset_grant(email: str) -> None:
    """Record a single-use 10-minute reset authorization after OTP verification."""
    db = get_database()
    email_norm = email.lower().strip()
    now = datetime.now(timezone.utc)
    db["email_otps"].delete_many({"email": email_norm, "purpose": "password_reset_verified"})
    db["email_otps"].insert_one(
        {
            "id": str(uuid.uuid4()),
            "email": email_norm,
            "purpose": "password_reset_verified",
            "consumed": False,
            "expires_at": (now + timedelta(minutes=10)).isoformat(),
            "created_at": now.isoformat(),
        }
    )


def consume_verified_reset_grant(email: str) -> bool:
    """Consume an active single-use password reset grant if present and unexpired."""
    db = get_database()
    email_norm = email.lower().strip()
    now = datetime.now(timezone.utc)
    rec = db["email_otps"].find_one(
        {"email": email_norm, "purpose": "password_reset_verified", "consumed": False}
    )
    if not rec:
        return False
    db["email_otps"].update_one({"id": rec["id"]}, {"$set": {"consumed": True}})
    expires_at = datetime.fromisoformat(rec["expires_at"])
    return now <= expires_at
