"""Dashboard Metrics, Screening Analytics, Excel/PDF Export, and Audit Logs routes."""

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.security import require_hr_user
from app.db.database import get_database
from app.services.audit import log_audit_event
from app.services.report_generator import generate_excel_report, generate_pdf_report

router = APIRouter(prefix="/reports", tags=["Reports & Analytics"])


@router.get("/dashboard")
def get_dashboard_overview(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]

    resumes = list(db["resumes"].find({"company_id": company_id}))
    jobs = list(db["jobs"].find({"company_id": company_id}))
    candidates = list(db["candidates"].find({"company_id": company_id}))
    rankings = list(db["rankings"].find({"company_id": company_id}))
    batches = list(db["batches"].find({"company_id": company_id}))
    audit_logs = list(db["audit_logs"].find({"company_id": company_id}).sort("created_at", -1).limit(12))

    total_resumes = len(resumes)
    total_jobs = len(jobs)
    candidates_analyzed = len(candidates)
    shortlisted = sum(1 for c in candidates if c.get("hr_status") == "shortlisted")
    in_review = sum(1 for c in candidates if c.get("hr_status") == "in_review")
    rejected = sum(1 for c in candidates if c.get("hr_status") == "rejected")
    pending_analysis = sum(1 for r in resumes if r.get("status") in {"parsed", "queued", "processing"})
    queued_batches = sum(1 for b in batches if b.get("status") in {"queued", "processing"})

    # Job-wise statistics
    job_stats: List[Dict[str, Any]] = []
    for job in jobs:
        job_ranks = [r for r in rankings if r.get("job_id") == job["id"]]
        avg_score = round(sum(float(r.get("match_score", 0)) for r in job_ranks) / len(job_ranks), 1) if job_ranks else 0.0
        top_score = round(max((float(r.get("match_score", 0)) for r in job_ranks), default=0.0), 1)
        job_shortlisted = sum(1 for r in job_ranks if r.get("hr_status") == "shortlisted")
        job_stats.append(
            {
                "job_id": job["id"],
                "title": job["title"],
                "department": job.get("department", "Engineering"),
                "status": job.get("status", "open"),
                "candidates_count": len(job_ranks),
                "shortlisted_count": job_shortlisted,
                "average_score": avg_score,
                "top_score": top_score,
            }
        )

    # Score distribution buckets for charts
    score_buckets = [
        {"range": "0-39%", "count": sum(1 for r in rankings if float(r.get("match_score", 0)) < 40)},
        {"range": "40-59%", "count": sum(1 for r in rankings if 40 <= float(r.get("match_score", 0)) < 60)},
        {"range": "60-79%", "count": sum(1 for r in rankings if 60 <= float(r.get("match_score", 0)) < 80)},
        {"range": "80-100%", "count": sum(1 for r in rankings if float(r.get("match_score", 0)) >= 80)},
    ]

    # Top recurring skills across candidates
    skill_counts: Dict[str, int] = {}
    for c in candidates:
        for sk in c.get("technical_skills", []):
            skill_counts[sk] = skill_counts.get(sk, 0) + 1
    top_skills = [
        {"skill": k, "count": v}
        for k, v in sorted(skill_counts.items(), key=lambda kv: -kv[1])[:10]
    ]

    return {
        "metrics": {
            "total_resumes": total_resumes,
            "total_jobs": total_jobs,
            "candidates_analyzed": candidates_analyzed,
            "shortlisted_candidates": shortlisted,
            "in_review_candidates": in_review,
            "rejected_candidates": rejected,
            "pending_analysis": pending_analysis + queued_batches,
        },
        "job_stats": job_stats,
        "score_distribution": score_buckets,
        "top_skills": top_skills,
        "recent_activities": audit_logs,
        "database_mode": db.backend_mode,
    }


@router.get("/job/{job_id}/export/excel")
def export_job_excel(job_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Response:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    rankings = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    rankings.sort(key=lambda r: int(r.get("rank", 9999)))
    xlsx_bytes = generate_excel_report(job, rankings)

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="report_exported_excel",
        resource_type="job",
        resource_id=job_id,
        details={"rows": len(rankings)},
    )
    safe_title = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in job["title"])
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="HireRank_{safe_title}.xlsx"'},
    )


@router.get("/job/{job_id}/export/pdf")
def export_job_pdf(job_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Response:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    rankings = list(db["rankings"].find({"company_id": company_id, "job_id": job_id}))
    rankings.sort(key=lambda r: int(r.get("rank", 9999)))
    pdf_bytes = generate_pdf_report(job, rankings)

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="report_exported_pdf",
        resource_type="job",
        resource_id=job_id,
        details={"rows": len(rankings)},
    )
    safe_title = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in job["title"])
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="HireRank_{safe_title}.pdf"'},
    )


@router.get("/audit-logs")
def get_audit_logs(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    logs = list(db["audit_logs"].find({"company_id": current_user["company_id"]}).sort("created_at", -1).limit(100))
    return {"audit_logs": logs}
