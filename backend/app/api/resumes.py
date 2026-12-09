"""Bulk Resume Upload, Validation, Duplicate Detection, Download, and Deletion API routes."""

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.core.config import get_settings
from app.core.security import require_hr_user
from app.db.database import get_database
from app.services.audit import log_audit_event
from app.services.resume_parser import (
    SUPPORTED_EXTENSIONS,
    compute_sha256,
    compute_text_fingerprint,
    extract_resume_text,
    unpack_zip_resumes,
)

router = APIRouter(prefix="/resumes", tags=["Resumes"])


def _store_single_resume(
    *,
    filename: str,
    raw_bytes: bytes,
    company_id: str,
    uploader_id: str,
) -> Dict[str, Any]:
    settings = get_settings()
    db = get_database()

    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        return {"filename": filename, "status": "rejected", "reason": f"Unsupported extension '{ext}'"}

    max_bytes = settings.MAX_FILE_SIZE_MB * 1024 * 1024
    if len(raw_bytes) == 0:
        return {"filename": filename, "status": "rejected", "reason": "Empty file"}
    if len(raw_bytes) > max_bytes:
        return {"filename": filename, "status": "rejected", "reason": f"Exceeds {settings.MAX_FILE_SIZE_MB}MB limit"}

    file_hash = compute_sha256(raw_bytes)
    dup_by_file = db["resumes"].find_one({"company_id": company_id, "file_hash": file_hash})
    if dup_by_file:
        return {
            "filename": filename,
            "status": "duplicate",
            "existing_resume_id": dup_by_file["id"],
            "existing_filename": dup_by_file["filename"],
            "reason": "Identical file already uploaded (SHA-256 match)",
        }

    # Parse text upfront for content duplicate detection and fast screening
    extracted_text = ""
    parser_used = ""
    parse_error = None
    try:
        extracted_text, parser_used = extract_resume_text(filename, raw_bytes)
    except Exception as exc:
        parse_error = str(exc)

    text_hash = compute_text_fingerprint(extracted_text) if extracted_text.strip() else ""
    if text_hash:
        dup_by_text = db["resumes"].find_one({"company_id": company_id, "text_hash": text_hash})
        if dup_by_text:
            return {
                "filename": filename,
                "status": "duplicate",
                "existing_resume_id": dup_by_text["id"],
                "existing_filename": dup_by_text["filename"],
                "reason": "Duplicate resume content detected",
            }

    resume_id = str(uuid.uuid4())
    company_dir = Path(settings.UPLOAD_DIR) / company_id
    company_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{resume_id}{ext}"
    dest_path = company_dir / safe_name
    dest_path.write_bytes(raw_bytes)

    now = datetime.now(timezone.utc).isoformat()
    resume_doc = {
        "id": resume_id,
        "company_id": company_id,
        "uploaded_by": uploader_id,
        "filename": Path(filename).name,
        "extension": ext,
        "size_bytes": len(raw_bytes),
        "file_hash": file_hash,
        "text_hash": text_hash,
        "file_path": str(dest_path),
        "extracted_text": extracted_text,
        "parser_used": parser_used,
        "status": "parsed" if extracted_text.strip() else ("parse_warning" if not parse_error else "failed"),
        "error_message": parse_error,
        "created_at": now,
        "updated_at": now,
    }
    db["resumes"].insert_one(resume_doc)
    return {
        "resume_id": resume_id,
        "filename": resume_doc["filename"],
        "size_bytes": len(raw_bytes),
        "status": resume_doc["status"],
        "parser_used": parser_used,
        "error_message": parse_error,
    }


@router.post("/upload")
async def bulk_upload_resumes(
    files: List[UploadFile] = File(...),
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    settings = get_settings()
    company_id = current_user["company_id"]

    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    candidates_to_store: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []

    for up in files:
        fname = up.filename or "unnamed"
        ext = Path(fname).suffix.lower()
        raw_bytes = await up.read()

        if ext == ".zip":
            try:
                inner_files = unpack_zip_resumes(raw_bytes, max_files=settings.MAX_UPLOAD_FILES_PER_BATCH)
                if not inner_files:
                    rejected.append({"filename": fname, "status": "rejected", "reason": "No PDF/DOCX resumes found in ZIP"})
                for item in inner_files:
                    candidates_to_store.append({"filename": item["filename"], "data": item["data"]})
            except ValueError as exc:
                rejected.append({"filename": fname, "status": "rejected", "reason": str(exc)})
        else:
            candidates_to_store.append({"filename": fname, "data": raw_bytes})

    if len(candidates_to_store) > settings.MAX_UPLOAD_FILES_PER_BATCH:
        raise HTTPException(
            status_code=400,
            detail=f"Batch limit exceeded: maximum {settings.MAX_UPLOAD_FILES_PER_BATCH} resumes per upload.",
        )

    uploaded: List[Dict[str, Any]] = []
    duplicates: List[Dict[str, Any]] = []

    for item in candidates_to_store:
        res = _store_single_resume(
            filename=item["filename"],
            raw_bytes=item["data"],
            company_id=company_id,
            uploader_id=current_user["id"],
        )
        if res["status"] == "duplicate":
            duplicates.append(res)
        elif res["status"] == "rejected":
            rejected.append(res)
        else:
            uploaded.append(res)

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="resumes_uploaded",
        resource_type="resume_batch",
        resource_id=str(uuid.uuid4()),
        details={"uploaded": len(uploaded), "duplicates": len(duplicates), "rejected": len(rejected)},
    )

    return {
        "uploaded": uploaded,
        "duplicates": duplicates,
        "rejected": rejected,
        "summary": {
            "uploaded_count": len(uploaded),
            "duplicate_count": len(duplicates),
            "rejected_count": len(rejected),
        },
    }


@router.get("")
def list_resumes(current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    resumes = list(db["resumes"].find({"company_id": current_user["company_id"]}).sort("created_at", -1))
    sanitized = []
    for r in resumes:
        copy_r = {k: v for k, v in r.items() if k not in {"extracted_text", "file_path"}}
        copy_r["text_length"] = len(r.get("extracted_text") or "")
        sanitized.append(copy_r)
    return {"resumes": sanitized}


@router.get("/{resume_id}/download")
def download_resume(resume_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> FileResponse:
    db = get_database()
    resume = db["resumes"].find_one({"id": resume_id, "company_id": current_user["company_id"]})
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    path = Path(resume["file_path"])
    if not path.exists():
        raise HTTPException(status_code=404, detail="Resume file missing from storage.")
    return FileResponse(path=str(path), filename=resume["filename"])


@router.delete("/{resume_id}")
def delete_resume(resume_id: str, current_user: Dict[str, Any] = Depends(require_hr_user)) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    resume = db["resumes"].find_one({"id": resume_id, "company_id": company_id})
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    path = Path(resume["file_path"])
    if path.exists():
        try:
            path.unlink()
        except Exception:
            pass

    db["resumes"].delete_one({"id": resume_id, "company_id": company_id})
    db["candidates"].delete_many({"resume_id": resume_id, "company_id": company_id})
    db["analyses"].delete_many({"resume_id": resume_id, "company_id": company_id})
    db["rankings"].delete_many({"resume_id": resume_id, "company_id": company_id})

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="resume_deleted",
        resource_type="resume",
        resource_id=resume_id,
        details={"filename": resume.get("filename")},
    )
    return {"message": "Resume and all derived candidate data permanently deleted."}
