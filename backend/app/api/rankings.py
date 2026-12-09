"""Candidate Ranking, Configurable Weights, HR Override, and Cross-Role Comparison routes."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.security import require_hr_user
from app.db.database import get_database
from app.models.schemas import MultiJobCompareRequest, RankOverrideRequest, RerankRequest
from app.services.ai_analyzer import analyze_resume_text, extract_job_requirements_from_jd
from app.services.audit import log_audit_event
from app.services.predefined_roles import PREDEFINED_ROLES_BY_KEY
from app.services.ranking_engine import compute_semantic_similarity, score_candidate_against_job
from app.workers.screening_worker import recompute_job_rank_positions
from pydantic import BaseModel, Field

router = APIRouter(prefix="/rankings", tags=["Rankings"])


class JobMatchSearchRequest(BaseModel):
    job_title: Optional[str] = None
    predefined_role_key: Optional[str] = None
    custom_description: Optional[str] = None
    skills_filter: List[str] = Field(default_factory=list)
    min_experience_years: Optional[float] = Field(default=None, ge=0)
    project_keyword: Optional[str] = None
    semantic_query: Optional[str] = None


@router.get("/job/{job_id}")
def get_job_rankings(
    job_id: str,
    status_filter: Optional[str] = Query(default=None),
    min_score: Optional[float] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    company = db["companies"].find_one({"id": company_id}) or {}
    blind_mode = bool(company.get("blind_screening_mode", False))

    rankings = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    rankings.sort(key=lambda r: int(r.get("rank", 9999)))

    filtered: List[Dict[str, Any]] = []
    for r in rankings:
        if status_filter and status_filter != "all" and r.get("hr_status") != status_filter:
            continue
        if min_score is not None and float(r.get("match_score", 0)) < min_score:
            continue
        if search:
            q = search.lower()
            haystack = " ".join(
                [
                    r.get("candidate_name") or "",
                    r.get("candidate_email") or "",
                    " ".join(r.get("matched_skills", [])),
                    " ".join(r.get("missing_required_skills", [])),
                ]
            ).lower()
            if q not in haystack:
                continue
        item = dict(r)
        if blind_mode:
            item["candidate_name"] = f"Candidate #{item.get('rank', '-')}"
            item["candidate_email"] = "Redacted (Blind Mode)"
        filtered.append(item)

    return {"job": job, "rankings": filtered, "blind_screening_mode": blind_mode}


@router.post("/job/{job_id}/recalculate")
def recalculate_job_rankings(
    job_id: str,
    payload: RerankRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    norm_weights = payload.weights.normalized()
    db["jobs"].update_one(
        {"id": job_id},
        {"$set": {"weights": norm_weights.model_dump(), "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    job["weights"] = norm_weights.model_dump()

    rankings = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    for r in rankings:
        resume = db["resumes"].find_one({"id": r["resume_id"], "company_id": company_id})
        if not resume or not resume.get("extracted_text"):
            continue
        analysis_data = analyze_resume_text(resume["extracted_text"], filename=resume["filename"])
        score_res = score_candidate_against_job(analysis_data, job, weights=norm_weights)
        db["rankings"].update_one(
            {"id": r["id"]},
            {
                "$set": {
                    "match_score": score_res["match_score"],
                    "score_breakdown": score_res["score_breakdown"],
                    "weights_used": score_res["weights_used"],
                    "matched_skills": score_res["matched_skills"],
                    "matched_optional_skills": score_res["matched_optional_skills"],
                    "missing_required_skills": score_res["missing_required_skills"],
                    "missing_information": score_res["missing_information"],
                    "explanation": score_res["explanation"],
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )

    updated = recompute_job_rank_positions(company_id, job_id)
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="rankings_recalculated",
        resource_type="job",
        resource_id=job_id,
        details={"weights": norm_weights.model_dump()},
    )
    return {"job_id": job_id, "weights": norm_weights.model_dump(), "rankings": updated}


@router.post("/{ranking_id}/override")
def override_candidate_rank(
    ranking_id: str,
    payload: RankOverrideRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    ranking = db["rankings"].find_one({"id": ranking_id, "company_id": company_id})
    if not ranking:
        raise HTTPException(status_code=404, detail="Ranking record not found.")

    now = datetime.now(timezone.utc).isoformat()
    db["rankings"].update_one(
        {"id": ranking_id},
        {
            "$set": {
                "hr_override_rank": payload.override_rank,
                "hr_override_reason": payload.reason.strip(),
                "hr_override_by": current_user["email"],
                "hr_override_at": now,
                "updated_at": now,
            }
        },
    )

    decision_doc = {
        "id": str(uuid.uuid4()),
        "company_id": company_id,
        "job_id": ranking["job_id"],
        "candidate_id": ranking["candidate_id"],
        "ranking_id": ranking_id,
        "actor_user_id": current_user["id"],
        "actor_email": current_user["email"],
        "action": "rank_override",
        "override_rank": payload.override_rank,
        "reason": payload.reason.strip(),
        "created_at": now,
    }
    db["hr_decisions"].insert_one(decision_doc)

    recomputed = recompute_job_rank_positions(company_id, ranking["job_id"])
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="rank_overridden",
        resource_type="ranking",
        resource_id=ranking_id,
        details={"override_rank": payload.override_rank, "reason": payload.reason},
    )
    return {"message": "Rank override recorded.", "rankings": recomputed}


@router.post("/compare-across-jobs")
def compare_resume_across_jobs(
    payload: MultiJobCompareRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    """Compare one candidate resume against multiple open job roles."""
    db = get_database()
    company_id = current_user["company_id"]
    cand = db["candidates"].find_one({"id": payload.candidate_id, "company_id": company_id})
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found.")

    resume = db["resumes"].find_one({"id": cand["resume_id"], "company_id": company_id})
    if not resume or not resume.get("extracted_text"):
        raise HTTPException(status_code=400, detail="Candidate resume text is unavailable.")

    analysis_data = analyze_resume_text(resume["extracted_text"], filename=resume["filename"])
    query: Dict[str, Any] = {"company_id": company_id}
    if payload.job_ids:
        query["id"] = {"$in": payload.job_ids}
    jobs = list(db["jobs"].find(query))

    comparisons: List[Dict[str, Any]] = []
    for job in jobs:
        score_res = score_candidate_against_job(analysis_data, job)
        comparisons.append(
            {
                "job_id": job["id"],
                "job_title": job["title"],
                "department": job.get("department"),
                "match_score": score_res["match_score"],
                "score_breakdown": score_res["score_breakdown"],
                "matched_skills": score_res["matched_skills"],
                "missing_required_skills": score_res["missing_required_skills"],
                "explanation": score_res["explanation"],
            }
        )
    comparisons.sort(key=lambda x: -x["match_score"])
    return {"candidate": cand, "job_matches": comparisons}


@router.post("/match-search")
def search_candidates_by_job_match(
    payload: JobMatchSearchRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    """AI Job Matching Engine: search all uploaded candidates by job role, skills, experience, projects, or semantic query."""
    db = get_database()
    company_id = current_user["company_id"]

    if payload.predefined_role_key and payload.predefined_role_key in PREDEFINED_ROLES_BY_KEY:
        tmpl = PREDEFINED_ROLES_BY_KEY[payload.predefined_role_key]
        target_job = {
            "title": tmpl["title"],
            "description": payload.custom_description or tmpl["description"],
            "required_skills": payload.skills_filter or tmpl["required_skills"],
            "optional_skills": tmpl["optional_skills"],
            "required_experience_years": payload.min_experience_years if payload.min_experience_years is not None else tmpl["required_experience_years"],
            "education_requirements": tmpl["education_requirements"],
            "responsibilities": tmpl["responsibilities"],
        }
    elif payload.custom_description or payload.job_title:
        extracted = extract_job_requirements_from_jd(
            payload.custom_description or payload.job_title or "",
            title=payload.job_title,
        )
        target_job = {
            "title": payload.job_title or "Custom Role Match",
            "description": payload.custom_description or payload.job_title or "",
            "required_skills": payload.skills_filter or extracted["required_skills"],
            "optional_skills": extracted["optional_skills"],
            "required_experience_years": payload.min_experience_years if payload.min_experience_years is not None else extracted["required_experience_years"],
            "education_requirements": extracted["education_requirements"],
            "responsibilities": extracted["responsibilities"],
        }
    else:
        target_job = {
            "title": "All-Skill Talent Search",
            "description": payload.semantic_query or "",
            "required_skills": payload.skills_filter,
            "optional_skills": [],
            "required_experience_years": payload.min_experience_years or 0.0,
            "education_requirements": [],
            "responsibilities": [],
        }

    # Ensure every uploaded resume is analyzed so unscreened resumes are also searchable
    resumes = list(db["resumes"].find({"company_id": company_id}))
    matches: List[Dict[str, Any]] = []
    for res in resumes:
        if not res.get("extracted_text"):
            continue
        analysis = analyze_resume_text(res["extracted_text"], filename=res["filename"])
        cand = db["candidates"].find_one({"resume_id": res["id"], "company_id": company_id})
        cand_id = cand["id"] if cand else res.get("candidate_id")

        if payload.min_experience_years is not None:
            cy = analysis.get("total_experience_years")
            if cy is not None and cy < payload.min_experience_years:
                continue

        if payload.project_keyword:
            pk = payload.project_keyword.lower()
            proj_blob = " ".join(p.get("title_or_summary", "") for p in analysis.get("projects", [])).lower()
            full_blob = analysis.get("sanitized_text", "").lower()
            if pk not in proj_blob and pk not in full_blob:
                continue

        score_res = score_candidate_against_job(analysis, target_job)
        sem_score = None
        if payload.semantic_query:
            sem_val, _ = compute_semantic_similarity(payload.semantic_query, analysis.get("sanitized_text", ""))
            sem_score = round(sem_val * 100.0, 1)

        matches.append(
            {
                "candidate_id": cand_id,
                "resume_id": res["id"],
                "candidate_name": (cand.get("full_name") if cand else analysis["contact"].get("name")) or res["filename"],
                "candidate_email": (cand.get("email") if cand else analysis["contact"].get("email")),
                "job_title": target_job["title"],
                "match_percentage": score_res["match_score"],
                "semantic_relevance": sem_score,
                "domain_fit_label": score_res["domain_fit_label"],
                "matching_skills": score_res["matched_skills"],
                "missing_required_skills": score_res["missing_required_skills"],
                "missing_information": score_res["missing_information"],
                "relevant_projects": [p.get("title_or_summary", "") for p in analysis.get("projects", [])[:3]],
                "experience_relevance": score_res["score_breakdown"]["relevant_experience"],
                "total_experience_years": analysis.get("total_experience_years"),
                "match_explanation": score_res["explanation"],
            }
        )

    matches.sort(key=lambda m: (-m["match_percentage"], -(m.get("semantic_relevance") or 0)))
    return {"target_job": target_job, "matches": matches}
