"""AI Voice Interview Sessions, Secure Candidate Links, Consent, Transcripts, and Performance Reports."""

from datetime import datetime, timezone
from pathlib import Path
import secrets
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.security import require_candidate_user, require_hr_user
from app.db.database import get_database
from app.services.ai_analyzer import analyze_resume_text
from app.services.audit import log_audit_event
from app.services.interview_engine import (
    evaluate_answer_and_followup,
    generate_interview_performance_report,
    generate_personalized_questions,
)
from app.services.predefined_roles import PREDEFINED_ROLES_BY_KEY
from app.services.ranking_engine import score_candidate_against_job
from app.services.report_generator import generate_interview_pdf_report
from app.services.resume_parser import SUPPORTED_EXTENSIONS, compute_sha256, extract_resume_text

router = APIRouter(prefix="/interviews", tags=["AI Voice Interviews"])


class CreateInterviewSessionRequest(BaseModel):
    candidate_id: str
    job_id: str
    max_questions: int = Field(default=5, ge=3, le=10)


class ConsentRequest(BaseModel):
    consented: bool
    voice_preference: Optional[str] = None


class AnswerSubmitRequest(BaseModel):
    question_id: str
    answer_text: str = Field(default="", max_length=8000)
    skipped: bool = False


def _lookup_session(token_or_id: str) -> Dict[str, Any]:
    db = get_database()
    sess = db["interview_sessions"].find_one({"session_token": token_or_id})
    if not sess:
        sess = db["interview_sessions"].find_one({"id": token_or_id})
    if not sess:
        sess = db["interview_sessions"].find_one({"access_code": token_or_id})
    if not sess:
        raise HTTPException(status_code=404, detail="Interview session not found or expired.")
    return sess


def _sanitize_for_candidate(sess: Dict[str, Any], report: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    questions = sess.get("questions", [])
    curr_idx = int(sess.get("current_question_index", 0))
    current_question = questions[curr_idx] if curr_idx < len(questions) else None
    return {
        "id": sess["id"],
        "session_token": sess["session_token"],
        "access_code": sess.get("access_code"),
        "candidate_name": sess.get("candidate_name", "Candidate"),
        "job_title": sess.get("job_title", "Role"),
        "company_name": sess.get("company_name", "HireRank AI Partner"),
        "status": sess.get("status", "pending"),
        "consent_given": bool(sess.get("consent_given", False)),
        "consent_at": sess.get("consent_at"),
        "voice_preference": sess.get("voice_preference"),
        "current_question_index": curr_idx,
        "total_questions": len(questions),
        "current_question": current_question,
        "transcript": sess.get("transcript", []),
        "completed_at": sess.get("completed_at"),
        "report_summary": {
            "overall_score": report.get("overall_score"),
            "strengths": report.get("strengths", []),
            "suggested_learning_topics": report.get("suggested_learning_topics", []),
            "hr_recommendation_note": report.get("hr_recommendation_note"),
        }
        if report
        else None,
    }


# ---- HR Endpoints ----

@router.post("/sessions")
def create_interview_session(
    payload: CreateInterviewSessionRequest,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]

    cand = db["candidates"].find_one({"id": payload.candidate_id, "company_id": company_id})
    if not cand:
        raise HTTPException(status_code=404, detail="Candidate not found.")
    job = db["jobs"].find_one({"id": payload.job_id, "company_id": company_id})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    company = db["companies"].find_one({"id": company_id}) or {}

    resume = db["resumes"].find_one({"id": cand["resume_id"], "company_id": company_id})
    analysis_data = (
        analyze_resume_text(resume["extracted_text"], filename=resume["filename"])
        if resume and resume.get("extracted_text")
        else {
            "technical_skills": cand.get("technical_skills", []),
            "projects": cand.get("projects", []),
            "work_experience": cand.get("work_experience", []),
            "total_experience_years": cand.get("total_experience_years"),
            "education": cand.get("education", []),
            "certifications": cand.get("certifications", []),
            "missing_information": cand.get("missing_information", []),
            "sanitized_text": cand.get("summary", ""),
        }
    )
    match_res = score_candidate_against_job(analysis_data, job)
    questions = generate_personalized_questions(cand, job, max_questions=payload.max_questions)

    now = datetime.now(timezone.utc).isoformat()
    session_id = str(uuid.uuid4())
    session_token = secrets.token_urlsafe(24)
    access_code = f"HR-{secrets.token_hex(3).upper()}"

    session_doc = {
        "id": session_id,
        "session_token": session_token,
        "access_code": access_code,
        "company_id": company_id,
        "company_name": company.get("name", "HireRank AI"),
        "created_by": current_user["id"],
        "candidate_id": cand["id"],
        "candidate_name": cand.get("full_name", "Candidate"),
        "candidate_email": (cand.get("email") or "").lower().strip() or None,
        "resume_id": cand["resume_id"],
        "job_id": job["id"],
        "job_title": job["title"],
        "job_match_score": match_res["match_score"],
        "questions": questions,
        "followup_count": 0,
        "current_question_index": 0,
        "transcript": [],
        "consent_given": False,
        "consent_at": None,
        "status": "pending",
        "created_at": now,
        "updated_at": now,
    }
    db["interview_sessions"].insert_one(session_doc)

    db["interview_invites"].insert_one(
        {
            "id": str(uuid.uuid4()),
            "access_code": access_code,
            "session_token": session_token,
            "session_id": session_id,
            "company_id": company_id,
            "job_id": job["id"],
            "job_title": job["title"],
            "candidate_id": cand["id"],
            "candidate_name": cand.get("full_name", "Candidate"),
            "candidate_email": (cand.get("email") or "").lower().strip() or None,
            "status": "invited",
            "created_at": now,
        }
    )

    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="interview_session_created",
        resource_type="interview_session",
        resource_id=session_id,
        details={"candidate_id": cand["id"], "job_id": job["id"], "questions_count": len(questions)},
    )

    return {
        "session": session_doc,
        "session_token": session_token,
        "access_code": access_code,
        "invite_path": f"/interview/{session_token}",
    }


@router.get("/sessions")
def list_interview_sessions(
    status_filter: Optional[str] = Query(default=None),
    job_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    query: Dict[str, Any] = {"company_id": company_id}
    if status_filter and status_filter != "all":
        query["status"] = status_filter
    if job_id:
        query["job_id"] = job_id

    sessions = list(db["interview_sessions"].find(query).sort("created_at", -1))
    reports_by_sess = {
        r["session_id"]: r for r in list(db["interview_reports"].find({"company_id": company_id}))
    }
    enriched = []
    for s in sessions:
        copy_s = dict(s)
        copy_s["report"] = reports_by_sess.get(s["id"])
        copy_s["invite_path"] = f"/interview/{s['session_token']}"
        enriched.append(copy_s)
    return {"sessions": enriched}


@router.get("/sessions/{session_id}")
def get_interview_session_hr(
    session_id: str,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    sess = db["interview_sessions"].find_one({"id": session_id, "company_id": company_id})
    if not sess:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    report = db["interview_reports"].find_one({"session_id": session_id})
    return {"session": sess, "report": report, "invite_path": f"/interview/{sess['session_token']}"}


@router.get("/sessions/{session_id}/pdf")
def download_interview_report_pdf(
    session_id: str,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Response:
    db = get_database()
    company_id = current_user["company_id"]
    sess = db["interview_sessions"].find_one({"id": session_id, "company_id": company_id})
    if not sess:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    report = db["interview_reports"].find_one({"session_id": session_id}) or {
        "overall_score": 0,
        "strengths": [],
        "areas_for_improvement": ["Interview not yet completed."],
        "suggested_learning_topics": [],
        "hr_recommendation_note": "Pending completion.",
    }
    pdf_bytes = generate_interview_pdf_report(sess, report)
    safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in sess.get("candidate_name", "Candidate"))
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="InterviewReport_{safe_name}.pdf"'},
    )


@router.delete("/sessions/{session_id}")
def delete_interview_session(
    session_id: str,
    current_user: Dict[str, Any] = Depends(require_hr_user),
) -> Dict[str, Any]:
    db = get_database()
    company_id = current_user["company_id"]
    deleted = db["interview_sessions"].delete_one({"id": session_id, "company_id": company_id})
    if not deleted:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    db["interview_reports"].delete_many({"session_id": session_id})
    db["interview_invites"].delete_many({"session_id": session_id})
    log_audit_event(
        company_id=company_id,
        actor_user_id=current_user["id"],
        actor_email=current_user["email"],
        action="interview_session_deleted",
        resource_type="interview_session",
        resource_id=session_id,
    )
    return {"message": "Interview session, transcript, and report permanently deleted."}


# ---- Candidate Endpoints (No HR Dashboard Access) ----

@router.get("/candidate/my-sessions")
def list_my_candidate_sessions(
    current_user: Dict[str, Any] = Depends(require_candidate_user),
) -> Dict[str, Any]:
    db = get_database()
    email = (current_user.get("email") or "").lower().strip()
    invite_code = current_user.get("invite_code")

    or_filters: List[Dict[str, Any]] = [{"candidate_user_id": current_user["id"]}]
    if email:
        or_filters.append({"candidate_email": email})
    if invite_code:
        or_filters.append({"access_code": invite_code})

    sessions = list(db["interview_sessions"].find({"$or": or_filters}).sort("created_at", -1))
    sanitized = []
    for s in sessions:
        report = db["interview_reports"].find_one({"session_id": s["id"]})
        sanitized.append(_sanitize_for_candidate(s, report))
    return {"sessions": sanitized}


@router.post("/candidate/self-start")
async def candidate_self_start_interview(
    file: UploadFile = File(...),
    role_key: str = Form(default="python_developer"),
    custom_job_title: Optional[str] = Form(default=None),
    custom_job_description: Optional[str] = Form(default=None),
    current_user: Dict[str, Any] = Depends(require_candidate_user),
) -> Dict[str, Any]:
    """Allow a logged-in candidate to upload their resume, pick a role, and start a real AI voice interview."""
    settings = get_settings()
    db = get_database()
    fname = file.filename or "resume.pdf"
    ext = Path(fname).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported file type. Upload a PDF or DOCX resume.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > settings.MAX_FILE_SIZE_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_FILE_SIZE_MB}MB limit.")

    extracted_text, parser_used = extract_resume_text(fname, raw_bytes)
    if not extracted_text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text from resume.")

    analysis = analyze_resume_text(extracted_text, filename=fname)

    # Determine target job role template or custom role
    if custom_job_title and custom_job_description:
        from app.services.ai_analyzer import extract_job_requirements_from_jd

        extracted_reqs = extract_job_requirements_from_jd(custom_job_description, title=custom_job_title)
        job_doc = {
            "id": f"cand-custom-{uuid.uuid4().hex[:8]}",
            "title": custom_job_title.strip(),
            "department": "Candidate Assessment",
            "description": custom_job_description.strip(),
            "required_skills": extracted_reqs["required_skills"],
            "optional_skills": extracted_reqs["optional_skills"],
            "required_experience_years": extracted_reqs["required_experience_years"],
            "education_requirements": extracted_reqs["education_requirements"],
            "responsibilities": extracted_reqs["responsibilities"],
        }
    else:
        tmpl = PREDEFINED_ROLES_BY_KEY.get(role_key) or next(iter(PREDEFINED_ROLES_BY_KEY.values()))
        job_doc = {
            "id": f"predef-{tmpl['key']}",
            "title": tmpl["title"],
            "department": tmpl["department"],
            "description": tmpl["description"],
            "required_skills": tmpl["required_skills"],
            "optional_skills": tmpl["optional_skills"],
            "required_experience_years": tmpl["required_experience_years"],
            "education_requirements": tmpl["education_requirements"],
            "responsibilities": tmpl["responsibilities"],
        }

    cand_id = f"cand-{current_user['id']}"
    resume_id = str(uuid.uuid4())
    cand_dir = Path(settings.UPLOAD_DIR) / "candidate_portal"
    cand_dir.mkdir(parents=True, exist_ok=True)
    dest_path = cand_dir / f"{resume_id}{ext}"
    dest_path.write_bytes(raw_bytes)

    now = datetime.now(timezone.utc).isoformat()
    db["resumes"].insert_one(
        {
            "id": resume_id,
            "company_id": "",
            "candidate_user_id": current_user["id"],
            "filename": Path(fname).name,
            "extension": ext,
            "size_bytes": len(raw_bytes),
            "file_hash": compute_sha256(raw_bytes),
            "file_path": str(dest_path),
            "extracted_text": extracted_text,
            "parser_used": parser_used,
            "status": "parsed",
            "created_at": now,
            "updated_at": now,
        }
    )

    cand_doc = {
        "id": cand_id,
        "company_id": "",
        "candidate_user_id": current_user["id"],
        "resume_id": resume_id,
        "full_name": current_user.get("full_name") or analysis["contact"].get("name") or "Candidate",
        "email": current_user.get("email"),
        "technical_skills": analysis["technical_skills"],
        "education": analysis["education"],
        "work_experience": analysis["work_experience"],
        "total_experience_years": analysis["total_experience_years"],
        "projects": analysis["projects"],
        "certifications": analysis["certifications"],
        "missing_information": analysis["missing_information"],
        "summary": analysis["summary"],
        "updated_at": now,
    }
    match_res = score_candidate_against_job(analysis, job_doc)
    questions = generate_personalized_questions(cand_doc, job_doc, max_questions=5)

    session_id = str(uuid.uuid4())
    session_token = secrets.token_urlsafe(24)
    access_code = f"CAND-{secrets.token_hex(3).upper()}"
    session_doc = {
        "id": session_id,
        "session_token": session_token,
        "access_code": access_code,
        "company_id": "",
        "company_name": "HireRank AI Assessment",
        "candidate_user_id": current_user["id"],
        "candidate_id": cand_id,
        "candidate_name": cand_doc["full_name"],
        "candidate_email": current_user.get("email"),
        "resume_id": resume_id,
        "job_id": job_doc["id"],
        "job_title": job_doc["title"],
        "job_snapshot": job_doc,
        "candidate_snapshot": cand_doc,
        "job_match_score": match_res["match_score"],
        "questions": questions,
        "followup_count": 0,
        "current_question_index": 0,
        "transcript": [],
        "consent_given": False,
        "consent_at": None,
        "status": "pending",
        "created_at": now,
        "updated_at": now,
    }
    db["interview_sessions"].insert_one(session_doc)

    return {
        "session": _sanitize_for_candidate(session_doc),
        "session_token": session_token,
        "job_match": {
            "match_score": match_res["match_score"],
            "matched_skills": match_res["matched_skills"],
            "missing_required_skills": match_res["missing_required_skills"],
            "missing_information": match_res["missing_information"],
            "explanation": match_res["explanation"],
        },
    }


@router.get("/access/{token}")
def get_interview_by_token(token: str) -> Dict[str, Any]:
    sess = _lookup_session(token)
    db = get_database()
    report = db["interview_reports"].find_one({"session_id": sess["id"]})
    return _sanitize_for_candidate(sess, report)


@router.post("/access/{token}/consent")
def submit_interview_consent(token: str, payload: ConsentRequest) -> Dict[str, Any]:
    if not payload.consented:
        raise HTTPException(status_code=400, detail="Explicit voice processing consent is required to begin.")
    sess = _lookup_session(token)
    db = get_database()
    now = datetime.now(timezone.utc).isoformat()
    updates: Dict[str, Any] = {
        "consent_given": True,
        "consent_at": now,
        "status": "in_progress" if sess.get("status") == "pending" else sess.get("status"),
        "updated_at": now,
    }
    if payload.voice_preference:
        updates["voice_preference"] = payload.voice_preference

    db["interview_sessions"].update_one({"id": sess["id"]}, {"$set": updates})
    updated = db["interview_sessions"].find_one({"id": sess["id"]})
    return _sanitize_for_candidate(updated)


@router.post("/access/{token}/answer")
def submit_interview_answer(token: str, payload: AnswerSubmitRequest) -> Dict[str, Any]:
    sess = _lookup_session(token)
    if not sess.get("consent_given"):
        raise HTTPException(status_code=403, detail="Please provide consent before submitting answers.")
    if sess.get("status") == "completed":
        db = get_database()
        report = db["interview_reports"].find_one({"session_id": sess["id"]})
        return {"session": _sanitize_for_candidate(sess, report), "completed": True}

    db = get_database()
    questions: List[Dict[str, Any]] = list(sess.get("questions", []))
    curr_idx = int(sess.get("current_question_index", 0))
    if curr_idx >= len(questions):
        raise HTTPException(status_code=400, detail="All interview questions have already been completed.")

    curr_q = questions[curr_idx]
    if curr_q["id"] != payload.question_id:
        raise HTTPException(status_code=400, detail="Question ID does not match the current active question.")

    job = sess.get("job_snapshot") or db["jobs"].find_one({"id": sess["job_id"]}) or {"title": sess.get("job_title", "Role"), "required_skills": []}
    candidate = sess.get("candidate_snapshot") or db["candidates"].find_one({"id": sess["candidate_id"]}) or {"full_name": sess.get("candidate_name", "Candidate")}

    now = datetime.now(timezone.utc).isoformat()
    transcript = list(sess.get("transcript", []))
    followup_count = int(sess.get("followup_count", 0))
    inserted_followup = None

    if payload.skipped or not payload.answer_text.strip():
        transcript.append(
            {
                "question_id": curr_q["id"],
                "category": curr_q.get("category", "General"),
                "question": curr_q["question"],
                "answer": "",
                "skipped": True,
                "evaluation": {"scores": {"overall": 0}, "feedback": "Question skipped by candidate."},
                "answered_at": now,
            }
        )
    else:
        allow_followup = followup_count < 2 and len(questions) < 8
        eval_res = evaluate_answer_and_followup(
            question_obj=curr_q,
            answer_text=payload.answer_text,
            job=job,
            allow_followup=allow_followup,
        )
        transcript.append(
            {
                "question_id": curr_q["id"],
                "category": curr_q.get("category", "General"),
                "question": curr_q["question"],
                "answer": payload.answer_text.strip(),
                "skipped": False,
                "evaluation": eval_res,
                "answered_at": now,
            }
        )

        if eval_res.get("followup_question"):
            followup_count += 1
            inserted_followup = {
                "id": f"q_fu_{followup_count}",
                "order": curr_idx + 2,
                "category": "Follow-Up",
                "question": eval_res["followup_question"],
                "expected_keywords": curr_q.get("expected_keywords", []),
                "evidence_source": f"Follow-up on {curr_q['id']}",
                "is_followup": True,
            }
            questions.insert(curr_idx + 1, inserted_followup)

    next_idx = curr_idx + 1
    is_completed = next_idx >= len(questions)

    updates: Dict[str, Any] = {
        "questions": questions,
        "transcript": transcript,
        "followup_count": followup_count,
        "current_question_index": next_idx,
        "status": "completed" if is_completed else "in_progress",
        "updated_at": now,
    }
    if is_completed:
        updates["completed_at"] = now

    db["interview_sessions"].update_one({"id": sess["id"]}, {"$set": updates})
    updated_sess = db["interview_sessions"].find_one({"id": sess["id"]})

    report_doc = None
    if is_completed:
        perf = generate_interview_performance_report(
            session=updated_sess,
            candidate=candidate,
            job=job,
        )
        report_doc = {
            "id": str(uuid.uuid4()),
            "session_id": sess["id"],
            "company_id": sess.get("company_id", ""),
            "candidate_id": sess["candidate_id"],
            "job_id": sess["job_id"],
            **perf,
            "created_at": now,
        }
        db["interview_reports"].insert_one(report_doc)
        if sess.get("company_id"):
            log_audit_event(
                company_id=sess["company_id"],
                actor_user_id=sess.get("candidate_id", ""),
                actor_email=sess.get("candidate_email") or "candidate",
                action="voice_interview_completed",
                resource_type="interview_session",
                resource_id=sess["id"],
                details={"overall_score": perf["overall_score"]},
            )

    return {
        "session": _sanitize_for_candidate(updated_sess, report_doc),
        "followup_added": inserted_followup is not None,
        "completed": is_completed,
    }
