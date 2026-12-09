"""Screening batch processor with Celery + Redis support and FastAPI BackgroundTasks fallback."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
import uuid

from app.core.config import get_settings
from app.db.database import get_database
from app.models.schemas import ScoringWeights
from app.services.ai_analyzer import analyze_resume_text
from app.services.audit import log_audit_event
from app.services.ranking_engine import score_candidate_against_job
from app.services.resume_parser import extract_resume_text

# Optional Celery app
celery_app = None
try:
    from celery import Celery  # type: ignore

    _settings = get_settings()
    celery_app = Celery(
        "hirerank_worker",
        broker=_settings.CELERY_BROKER_URL,
        backend=_settings.CELERY_RESULT_BACKEND,
    )
    celery_app.conf.task_serializer = "json"
    celery_app.conf.result_serializer = "json"
    celery_app.conf.accept_content = ["json"]
except Exception:
    celery_app = None


def recompute_job_rank_positions(company_id: str, job_id: str) -> List[Dict[str, Any]]:
    """Assign 1..N rank positions ordered by effective rank (HR override or AI score)."""
    db = get_database()
    rankings = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    rankings.sort(key=lambda r: (-float(r.get("match_score", 0)), r.get("created_at", "")))

    # Apply AI rank first, then honor HR overrides smoothly
    for idx, r in enumerate(rankings, start=1):
        r["ai_rank"] = idx

    overridden = [r for r in rankings if r.get("hr_override_rank") is not None]
    normal = [r for r in rankings if r.get("hr_override_rank") is None]
    final_order: List[Optional[Dict[str, Any]]] = [None] * len(rankings)

    for r in sorted(overridden, key=lambda x: int(x["hr_override_rank"])):
        pos = max(0, min(len(rankings) - 1, int(r["hr_override_rank"]) - 1))
        while pos < len(final_order) and final_order[pos] is not None:
            pos += 1
        if pos < len(final_order):
            final_order[pos] = r
        else:
            normal.append(r)

    normal_iter = iter(normal)
    for i in range(len(final_order)):
        if final_order[i] is None:
            final_order[i] = next(normal_iter, None)

    result: List[Dict[str, Any]] = []
    for idx, r in enumerate(final_order, start=1):
        if r is None:
            continue
        db["rankings"].update_one(
            {"id": r["id"]},
            {"$set": {"rank": idx, "ai_rank": r["ai_rank"], "updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        r["rank"] = idx
        result.append(r)
    return result


def process_screening_batch(
    batch_id: str,
    company_id: str,
    job_id: str,
    resume_ids: List[str],
    actor_user_id: str,
    actor_email: str,
    weights_dict: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """Execute resume parsing, AI analysis, candidate creation/update, and ranking for a batch."""
    db = get_database()
    now_iso = datetime.now(timezone.utc).isoformat()
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        db["batches"].update_one(
            {"id": batch_id},
            {"$set": {"status": "failed", "error": "Target job not found", "updated_at": now_iso}},
        )
        return {"status": "failed"}

    weights = ScoringWeights(**(weights_dict or job.get("weights") or {}))

    db["batches"].update_one(
        {"id": batch_id},
        {"$set": {"status": "processing", "started_at": now_iso, "updated_at": now_iso}},
    )

    processed = 0
    failed = 0
    item_results: List[Dict[str, Any]] = []

    for rid in resume_ids:
        resume = db["resumes"].find_one({"id": rid, "company_id": company_id})
        if not resume:
            failed += 1
            item_results.append({"resume_id": rid, "status": "failed", "error": "Resume not found"})
            continue

        try:
            raw_text = resume.get("extracted_text") or ""
            parser_used = resume.get("parser_used") or "cached"
            if not raw_text.strip():
                file_path = Path(resume["file_path"])
                raw_bytes = file_path.read_bytes()
                raw_text, parser_used = extract_resume_text(resume["filename"], raw_bytes)
                db["resumes"].update_one(
                    {"id": rid},
                    {"$set": {"extracted_text": raw_text, "parser_used": parser_used, "status": "parsed"}},
                )

            if not raw_text.strip():
                raise ValueError("No readable text could be extracted from file (possibly scanned image-only PDF).")

            analysis_data = analyze_resume_text(raw_text, filename=resume["filename"])
            contact = analysis_data["contact"]

            # Create or update candidate record
            existing_cand = db["candidates"].find_one({"resume_id": rid, "company_id": company_id})
            cand_id = existing_cand["id"] if existing_cand else str(uuid.uuid4())
            cand_doc = {
                "id": cand_id,
                "company_id": company_id,
                "resume_id": rid,
                "full_name": contact.get("name") or resume["filename"],
                "email": contact.get("email"),
                "phone": contact.get("phone"),
                "location": contact.get("location"),
                "linkedin": contact.get("linkedin"),
                "github": contact.get("github"),
                "languages": analysis_data["languages"],
                "technical_skills": analysis_data["technical_skills"],
                "education": analysis_data["education"],
                "work_experience": analysis_data["work_experience"],
                "total_experience_years": analysis_data["total_experience_years"],
                "projects": analysis_data["projects"],
                "certifications": analysis_data["certifications"],
                "missing_information": analysis_data["missing_information"],
                "summary": analysis_data["summary"],
                "hr_status": existing_cand.get("hr_status", "pending_review") if existing_cand else "pending_review",
                "notes": existing_cand.get("notes", []) if existing_cand else [],
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if existing_cand:
                db["candidates"].update_one({"id": cand_id}, {"$set": cand_doc})
            else:
                cand_doc["created_at"] = datetime.now(timezone.utc).isoformat()
                db["candidates"].insert_one(cand_doc)

            # Save analysis record (history)
            analysis_id = str(uuid.uuid4())
            analysis_doc = {
                "id": analysis_id,
                "company_id": company_id,
                "job_id": job_id,
                "candidate_id": cand_id,
                "resume_id": rid,
                "parser_used": parser_used,
                "extracted": {k: v for k, v in analysis_data.items() if k != "sanitized_text"},
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            db["analyses"].insert_one(analysis_doc)

            # Score & store ranking
            score_res = score_candidate_against_job(analysis_data, job, weights=weights)
            existing_rank = db["rankings"].find_one(
                {"company_id": company_id, "job_id": job_id, "candidate_id": cand_id}
            )
            rank_id = existing_rank["id"] if existing_rank else str(uuid.uuid4())
            rank_doc = {
                "id": rank_id,
                "company_id": company_id,
                "job_id": job_id,
                "job_title": job["title"],
                "candidate_id": cand_id,
                "candidate_name": cand_doc["full_name"],
                "candidate_email": cand_doc["email"],
                "resume_id": rid,
                "analysis_id": analysis_id,
                "batch_id": batch_id,
                "match_score": score_res["match_score"],
                "domain_fit_label": score_res.get("domain_fit_label"),
                "best_fit_role": score_res.get("best_fit_role"),
                "score_breakdown": score_res["score_breakdown"],
                "weights_used": score_res["weights_used"],
                "matched_skills": score_res["matched_skills"],
                "matched_optional_skills": score_res["matched_optional_skills"],
                "missing_required_skills": score_res["missing_required_skills"],
                "missing_information": score_res["missing_information"],
                "similarity_engine": score_res["similarity_engine"],
                "explanation": score_res["explanation"],
                "total_experience_years": cand_doc["total_experience_years"],
                "education_summary": cand_doc["education"][0]["degree"] if cand_doc["education"] else "Not mentioned",
                "hr_status": cand_doc["hr_status"],
                "hr_override_rank": existing_rank.get("hr_override_rank") if existing_rank else None,
                "hr_override_reason": existing_rank.get("hr_override_reason") if existing_rank else None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if existing_rank:
                db["rankings"].update_one({"id": rank_id}, {"$set": rank_doc})
            else:
                rank_doc["created_at"] = datetime.now(timezone.utc).isoformat()
                db["rankings"].insert_one(rank_doc)

            db["resumes"].update_one(
                {"id": rid},
                {"$set": {"status": "analyzed", "candidate_id": cand_id, "updated_at": datetime.now(timezone.utc).isoformat()}},
            )

            processed += 1
            item_results.append(
                {
                    "resume_id": rid,
                    "filename": resume["filename"],
                    "candidate_id": cand_id,
                    "candidate_name": cand_doc["full_name"],
                    "match_score": score_res["match_score"],
                    "status": "analyzed",
                }
            )
        except Exception as exc:
            failed += 1
            db["resumes"].update_one(
                {"id": rid},
                {"$set": {"status": "failed", "error_message": str(exc), "updated_at": datetime.now(timezone.utc).isoformat()}},
            )
            item_results.append(
                {"resume_id": rid, "filename": resume.get("filename"), "status": "failed", "error": str(exc)}
            )

        db["batches"].update_one(
            {"id": batch_id},
            {
                "$set": {
                    "processed_count": processed,
                    "failed_count": failed,
                    "items": item_results,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            },
        )

    recompute_job_rank_positions(company_id, job_id)

    final_status = "completed" if failed < len(resume_ids) or not resume_ids else "failed"
    db["batches"].update_one(
        {"id": batch_id},
        {
            "$set": {
                "status": final_status,
                "processed_count": processed,
                "failed_count": failed,
                "items": item_results,
                "completed_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        },
    )

    log_audit_event(
        company_id=company_id,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        action="screening_batch_completed",
        resource_type="batch",
        resource_id=batch_id,
        details={"job_id": job_id, "processed": processed, "failed": failed},
    )
    return {"status": final_status, "processed": processed, "failed": failed}


if celery_app is not None:
    @celery_app.task(name="hirerank.process_screening_batch")
    def celery_process_screening_batch(
        batch_id: str,
        company_id: str,
        job_id: str,
        resume_ids: List[str],
        actor_user_id: str,
        actor_email: str,
        weights_dict: Optional[Dict[str, float]] = None,
    ) -> Dict[str, Any]:
        return process_screening_batch(
            batch_id=batch_id,
            company_id=company_id,
            job_id=job_id,
            resume_ids=resume_ids,
            actor_user_id=actor_user_id,
            actor_email=actor_email,
            weights_dict=weights_dict,
        )
