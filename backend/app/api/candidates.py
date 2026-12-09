"""Candidate Profile, Search, Comparison, HR Decisions, and Data Deletion routes."""

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.security import require_hr_user
from app.db.database import get_database
from app.models.schemas import CandidateCompareRequest, HRDecisionRequest
from app.services.audit import log_audit_event

router = APIRouter(prefix="/candidates", tags=["Candidates"])

ACTION_TO_STATUS = {
    "shortlist": "shortlisted",
    "mark_for_review": "in_review",
    "reject": "rejected",
    "hire": "hired",
}


@router.get("")
def list_candidates(
    status_filter: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    skill: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    candidates = list(db["candidates"].find({"company_id": company_id}).sort("updated_at", -1))
    rankings = list(db["rankings"].find({"company_id": company_id}))

    best_rank_by_cand: Dict[str, Dict[str, Any]] = {}
    for r in rankings:
        cid = r["candidate_id"]
        if cid not in best_rank_by_cand or float(r.get("match_score", 0)) > float(best_rank_by_cand[cid].get("match_score", 0)):
            best_rank_by_cand[cid] = r

    results: List[Dict[str, Any]] = []
    for c in candidates:
        if status_filter and status_filter != "all" and c.get("hr_status") != status_filter:
            continue
        if skill and not any(skill.lower() in s.lower() for s in c.get("technical_skills", [])):
            continue
        if search:
            q = search.lower()
            blob = " ".join(
                [
                    c.get("full_name") or "",
                    c.get("email") or "",
                    c.get("summary") or "",
                    " ".join(c.get("technical_skills", [])),
                ]
            ).lower()
            if q not in blob:
                continue
        c["best_ranking"] = best_rank_by_cand.get(c["id"])
        results.append(c)

    return {"candidates": results}


@router.post("/compare")
def compare_candidates(
    payload: CandidateCompareRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": payload.job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    items: List[Dict[str, Any]] = []
    for cid in payload.candidate_ids:
        cand = db["candidates"].find_one({"id": cid, "company_id": company_id})
        if not cand:
            continue
        ranking = db["rankings"].find_one({"company_id": company_id, "job_id": payload.job_id, "candidate_id": cid})
        items.append({"candidate": cand, "ranking": ranking})

    if len(items) < 2:
        raise HTTPException(status_code=400, detail="Select at least 2 valid candidates to compare.")
    return {"job": job, "comparison": items}


@router.get("/{candidate_id}")
def get_candidate_detail(
    candidate_id: str,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    cand = db["candidates"].find_one({"id": candidate_id, "company_id": company_id})
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found.")

    resume = db["resumes"].find_one({"id": cand["resume_id"], "company_id": company_id})
    analyses = list(db["analyses"].find({"company_id": company_id, "candidate_id": candidate_id}).sort("created_at", -1))
    rankings = list(db["rankings"].find({"company_id": company_id, "candidate_id": candidate_id}).sort("match_score", -1))
    decisions = list(db["hr_decisions"].find({"company_id": company_id, "candidate_id": candidate_id}).sort("created_at", -1))

    return {
        "candidate": cand,
        "resume": {
            "id": resume["id"],
            "filename": resume["filename"],
            "size_bytes": resume.get("size_bytes"),
            "parser_used": resume.get("parser_used"),
            "created_at": resume.get("created_at"),
        }
        if resume
        else None,
        "analyses": analyses,
        "rankings": rankings,
        "decisions": decisions,
    }


@router.post("/{candidate_id}/decisions")
def record_hr_decision(
    candidate_id: str,
    payload: HRDecisionRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    cand = db["candidates"].find_one({"id": candidate_id, "company_id": company_id})
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found.")

    now = datetime.now(timezone.utc).isoformat()
    new_status = cand.get("hr_status", "pending_review")
    if payload.action in ACTION_TO_STATUS:
        new_status = ACTION_TO_STATUS[payload.action]
    elif payload.action == "change_status" and payload.status:
        new_status = payload.status

    notes = list(cand.get("notes", []))
    if payload.note and payload.note.strip():
        notes.insert(
            0,
            {
                "id": str(uuid.uuid4()),
                "author_email": current_user["email"],
                "author_name": current_user["full_name"],
                "text": payload.note.strip(),
                "action": payload.action,
                "created_at": now,
            },
        )

    db["candidates"].update_one(
        {"id": candidate_id},
        {"$set": {"hr_status": new_status, "notes": notes, "updated_at": now}},
    )

    rank_filter: Dict[str, Any] = {"company_id": company_id, "candidate_id": candidate_id}
    if payload.job_id:
        rank_filter["job_id"] = payload.job_id
    for r in list(db["rankings"].find(rank_filter)):
        db["rankings"].update_one({"id": r["id"]}, {"$set": {"hr_status": new_status, "updated_at": now}})

    decision_doc = {
        "id": str(uuid.uuid4()),
        "company_id": company_id,
        "candidate_id": candidate_id,
        "job_id": payload.job_id,
        "actor_user_id": current_user["id"],
        "actor_email": current_user["email"],
        "action": payload.action,
        "new_status": new_status,
        "note": payload.note.strip() if payload.note else None,
        "created_at": now,
    }
    db["hr_decisions"].insert_one(decision_doc)

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action=f"hr_decision_{payload.action}",
        resource_type="candidate",
        resource_id=candidate_id,
        details={"new_status": new_status, "job_id": payload.job_id},
    )
    return {
        "candidate": db["candidates"].find_one({"id": candidate_id}),
        "decision": decision_doc,
    }


@router.delete("/{candidate_id}")
def delete_candidate_data(
    candidate_id: str,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    """GDPR/privacy deletion control for a candidate and associated resume."""
    db = get_database()
    company_id = current_user["company_id"]
    cand = db["candidates"].find_one({"id": candidate_id, "company_id": company_id})
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found.")

    resume_id = cand.get("resume_id")
    if resume_id:
        resume = db["resumes"].find_one({"id": resume_id, "company_id": company_id})
        if resume and resume.get("file_path"):
            p = Path(resume["file_path"])
            if p.exists():
                try:
                    p.unlink()
                except Exception:
                    pass
        db["resumes"].delete_one({"id": resume_id, "company_id": company_id})

    db["candidates"].delete_one({"id": candidate_id, "company_id": company_id})
    db["analyses"].delete_many({"candidate_id": candidate_id, "company_id": company_id})
    db["rankings"].delete_many({"candidate_id": candidate_id, "company_id": company_id})
    db["hr_decisions"].delete_many({"candidate_id": candidate_id, "company_id": company_id})

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="candidate_data_deleted",
        resource_type="candidate",
        resource_id=candidate_id,
    )
    return {"message": "Candidate profile, resume, and analysis data permanently deleted."}
