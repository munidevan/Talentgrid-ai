"""Company Profile, Scoring Defaults, and Privacy Settings routes."""

from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException

from app.core.security import require_hr_user
from app.db.database import get_database
from app.models.schemas import CompanyUpdate
from app.services.audit import log_audit_event

router = APIRouter(prefix="/companies", tags=["Companies"])


@router.get("/current")
def get_current_company(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company = db["companies"].find_one({"id": current_user["company_id"]})
    if not company:
        raise HTTPException(status_code=404, detail="Company profile not found.")
    return company


@router.put("/current")
def update_current_company(
    payload: CompanyUpdate,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    updates: Dict[str, Any] = {"updated_at": datetime.now(timezone.utc).isoformat()}
    for field in ("name", "industry", "size", "website", "location", "retention_days", "blind_screening_mode"):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val
    if payload.default_weights is not None:
        updates["default_weights"] = payload.default_weights.normalized().model_dump()

    db["companies"].update_one({"id": company_id}, {"$set": updates})
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="company_settings_updated",
        resource_type="company",
        resource_id=company_id,
        details={"fields": list(updates.keys())},
    )
    return db["companies"].find_one({"id": company_id})
