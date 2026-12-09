"""Job Management and NLP Requirement Extraction API routes."""

from datetime import datetime, timezone
from typing import Any, Dict, List
import uuid

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import require_hr_user
from app.db.database import get_database
from app.models.schemas import JobCreateRequest, JobExtractRequest, JobUpdateRequest, ScoringWeights
from app.services.ai_analyzer import extract_job_requirements_from_jd
from app.services.audit import log_audit_event
from app.services.predefined_roles import PREDEFINED_ROLES, PREDEFINED_ROLES_BY_KEY

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.get("/predefined-roles")
def list_predefined_roles() -> Dict[str, Any]:
    return {"roles": PREDEFINED_ROLES}


@router.post("/extract-requirements")
def extract_requirements(
    payload: JobExtractRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    return extract_job_requirements_from_jd(payload.description, title=payload.title)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreateRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    company = db["companies"].find_one({"id": company_id}) or {}
    default_weights = ScoringWeights(**(company.get("default_weights") or {}))
    weights = (payload.weights or default_weights).normalized().model_dump()

    req_skills = list(payload.required_skills)
    opt_skills = list(payload.optional_skills)
    edu_reqs = list(payload.education_requirements)
    responsibilities = list(payload.responsibilities)
    req_exp = payload.required_experience_years

    if payload.role_type == "predefined" and payload.predefined_role_key in PREDEFINED_ROLES_BY_KEY:
        tmpl = PREDEFINED_ROLES_BY_KEY[payload.predefined_role_key]
        req_skills = req_skills or list(tmpl["required_skills"])
        opt_skills = opt_skills or list(tmpl["optional_skills"])
        edu_reqs = edu_reqs or list(tmpl["education_requirements"])
        responsibilities = responsibilities or list(tmpl["responsibilities"])
        if req_exp == 0:
            req_exp = float(tmpl["required_experience_years"])
    elif not req_skills:
        extracted = extract_job_requirements_from_jd(payload.description, title=payload.title)
        req_skills = extracted["required_skills"]
        opt_skills = opt_skills or extracted["optional_skills"]
        edu_reqs = edu_reqs or extracted["education_requirements"]
        responsibilities = responsibilities or extracted["responsibilities"]
        if req_exp == 0:
            req_exp = extracted["required_experience_years"]

    now = datetime.now(timezone.utc).isoformat()
    job_id = str(uuid.uuid4())
    job_doc = {
        "id": job_id,
        "company_id": company_id,
        "created_by": current_user["id"],
        "title": payload.title.strip(),
        "role_type": payload.role_type,
        "predefined_role_key": payload.predefined_role_key,
        "department": payload.department.strip(),
        "location": payload.location.strip(),
        "employment_type": payload.employment_type.strip(),
        "description": payload.description.strip(),
        "required_skills": req_skills,
        "optional_skills": opt_skills,
        "required_experience_years": req_exp,
        "education_requirements": edu_reqs,
        "responsibilities": responsibilities,
        "weights": weights,
        "status": payload.status,
        "created_at": now,
        "updated_at": now,
    }
    db["jobs"].insert_one(job_doc)

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="job_created",
        resource_type="job",
        resource_id=job_id,
        details={"title": job_doc["title"], "role_type": job_doc["role_type"]},
    )
    return job_doc


@router.get("")
def list_jobs(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    jobs = list(db["jobs"].find({"company_id": company_id}).sort("created_at", -1))
    enriched: List[Dict[str, Any]] = []
    for job in jobs:
        ranks = list(db["rankings"].find({"company_id": company_id, "job_id": job["id"]}))
        shortlisted_count = sum(1 for r in ranks if r.get("hr_status") == "shortlisted")
        avg_score = round(sum(float(r.get("match_score", 0)) for r in ranks) / len(ranks), 1) if ranks else 0.0
        job["candidates_count"] = len(ranks)
        job["shortlisted_count"] = shortlisted_count
        job["average_score"] = avg_score
        enriched.append(job)
    return {"jobs": enriched}


@router.get("/{job_id}")
def get_job(job_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    ranks = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    job["candidates_count"] = len(ranks)
    job["shortlisted_count"] = sum(1 for r in ranks if r.get("hr_status") == "shortlisted")
    return job


@router.put("/{job_id}")
def update_job(
    job_id: str,
    payload: JobUpdateRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    updates: Dict[str, Any] = {"updated_at": datetime.now(timezone.utc).isoformat()}
    for field in (
        "title",
        "department",
        "location",
        "employment_type",
        "description",
        "required_skills",
        "optional_skills",
        "required_experience_years",
        "education_requirements",
        "responsibilities",
        "status",
    ):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val
    if payload.weights is not None:
        updates["weights"] = payload.weights.normalized().model_dump()

    db["jobs"].update_one({"id": job_id, "company_id": company_id}, {"$set": updates})
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="job_updated",
        resource_type="job",
        resource_id=job_id,
    )
    return db["jobs"].find_one({"id": job_id, "company_id": company_id})


@router.delete("/{job_id}")
def delete_job(job_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    deleted = db["jobs"].delete_one({"id": job_id, "company_id": company_id})
    if not deleted:
        raise HTTPException(status_code=404, detail="Job not found.")
    db["rankings"].delete_many({"company_id": company_id, "job_id": job_id})
    db["analyses"].delete_many({"company_id": company_id, "job_id": job_id})
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="job_deleted",
        resource_type="job",
        resource_id=job_id,
    )
    return {"message": "Job and associated rankings deleted."}
