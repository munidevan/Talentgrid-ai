"""AI Screening Batch Execution & Real-Time Progress API routes."""

from datetime import datetime, timezone
from typing import Any, Dict, List
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException

from app.core.config import get_settings
from app.core.security import require_hr_user
from app.db.database import get_database
from app.models.schemas import ScreeningStartRequest
from app.workers.screening_worker import celery_app, process_screening_batch

router = APIRouter(prefix="/screening", tags=["Screening"])


def _can_use_celery() -> bool:
    settings = get_settings()
    if celery_app is None:
        return False
    try:
        import redis  # type: ignore

        client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=0.5)
        client.ping()
        # Ensure at least one Celery worker is actually online and consuming tasks
        insp = celery_app.control.inspect(timeout=0.6)
        active_workers = insp.ping()
        return bool(active_workers)
    except Exception:
        return False


@router.post("/start")
def start_screening(
    payload: ScreeningStartRequest,
    background_tasks: BackgroundTasks,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    job = db["jobs"].find_one({"id": payload.job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Target job not found.")

    resume_ids: List[str] = list(payload.resume_ids or [])
    if not resume_ids:
        all_resumes = list(db["resumes"].find({"company_id": company_id}))
        resume_ids = [r["id"] for r in all_resumes]

    if not resume_ids:
        raise HTTPException(status_code=400, detail="No resumes available to screen. Upload resumes first.")

    batch_id = payload.batch_id or str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    weights_dict = payload.weights.normalized().model_dump() if payload.weights else job.get("weights")

    batch_doc = {
        "id": batch_id,
        "company_id": company_id,
        "job_id": payload.job_id,
        "job_title": job["title"],
        "created_by": current_user["id"],
        "resume_ids": resume_ids,
        "total_count": len(resume_ids),
        "processed_count": 0,
        "failed_count": 0,
        "status": "queued",
        "items": [],
        "created_at": now,
        "updated_at": now,
    }
    db["batches"].insert_one(batch_doc)

    if _can_use_celery():
        from app.workers.screening_worker import celery_process_screening_batch

        celery_process_screening_batch.delay(
            batch_id=batch_id,
            company_id=company_id,
            job_id=payload.job_id,
            resume_ids=resume_ids,
            actor_user_id=current_user["id"],
            actor_email=current_user["email"],
            weights_dict=weights_dict,
        )
        queue_mode = "celery"
    else:
        background_tasks.add_task(
            process_screening_batch,
            batch_id=batch_id,
            company_id=company_id,
            job_id=payload.job_id,
            resume_ids=resume_ids,
            actor_user_id=current_user["id"],
            actor_email=current_user["email"],
            weights_dict=weights_dict,
        )
        queue_mode = "background_task"

    return {
        "batch_id": batch_id,
        "status": "queued",
        "queue_mode": queue_mode,
        "total_count": len(resume_ids),
        "job_id": payload.job_id,
        "job_title": job["title"],
    }


@router.get("/batches")
def list_batches(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    batches = list(db["batches"].find({"company_id": current_user["company_id"]}).sort("created_at", -1))
    return {"batches": batches}


@router.get("/batches/{batch_id}")
def get_batch_status(batch_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    batch = db["batches"].find_one({"id": batch_id, "company_id": current_user["company_id"]})
    if not batch:
        raise HTTPException(status_code=404, detail="Screening batch not found.")
    return batch
