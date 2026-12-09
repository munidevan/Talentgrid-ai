"""Audit logging service for privacy, compliance, and HR decision traceability."""

from datetime import datetime, timezone
from typing import Any, Dict, Optional
import uuid

from app.db.database import get_database


def log_audit_event(
    *,
    company_id: str,
    actor_user_id: str,
    actor_email: str,
    action: str,
    resource_type: str,
    resource_id: str,
    details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    db = get_database()
    entry = {
        "id": str(uuid.uuid4()),
        "company_id": company_id,
        "actor_user_id": actor_user_id,
        "actor_email": actor_email,
        "action": action,
        "resource_type": resource_type,
        "resource_id": resource_id,
        "details": details or {},
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    db["audit_logs"].insert_one(entry)
    return entry
