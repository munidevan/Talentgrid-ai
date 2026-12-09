"""Authentication and User Profile API routes."""

from datetime import datetime, timezone
from typing import Any, Dict
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.security import HTTPAuthorizationCredentials

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    create_reset_token,
    decode_token,
    get_current_user,
    hash_password,
    require_candidate_user,
    security_scheme,
    verify_firebase_id_token,
    verify_password,
)
from app.db.database import get_database
from app.models.schemas import (
    CandidateInviteLoginRequest,
    FirebaseAuthRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    ScoringWeights,
    UserProfileUpdate,
)
from app.services.audit import log_audit_event

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _safe_user(user: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": user["id"],
        "email": user["email"],
        "full_name": user["full_name"],
        "role": user.get("role", "hr"),
        "role_title": user.get("role_title", "HR Recruiter"),
        "company_id": user.get("company_id", ""),
        "invite_code": user.get("invite_code"),
        "is_verified": user.get("is_verified", True),
        "phone": user.get("phone"),
        "theme_preference": user.get("theme_preference", "light"),
        "auth_provider": user.get("auth_provider", "local"),
        "created_at": user.get("created_at"),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest) -> Dict[str, Any]:
    db = get_database()
    email_norm = payload.email.lower().strip()
    if db["users"].find_one({"email": email_norm}):
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    now = datetime.now(timezone.utc).isoformat()
    user_id = str(uuid.uuid4())
    role = payload.role

    if role == "hr":
        comp_name = (payload.company_name or f"{payload.full_name.strip()} Organization").strip()
        if len(comp_name) < 2:
            raise HTTPException(status_code=400, detail="Company name is required for HR registration.")
        company_id = str(uuid.uuid4())
        company_doc = {
            "id": company_id,
            "name": comp_name,
            "industry": "Technology & Recruiting",
            "size": "11-50",
            "website": "",
            "location": "",
            "retention_days": 365,
            "blind_screening_mode": False,
            "default_weights": ScoringWeights().model_dump(),
            "created_at": now,
            "updated_at": now,
        }
        db["companies"].insert_one(company_doc)
    else:
        company_id = ""
        company_doc = None

    user_doc = {
        "id": user_id,
        "email": email_norm,
        "full_name": payload.full_name.strip(),
        "role": role,
        "role_title": "Candidate" if role == "candidate" else payload.role_title.strip(),
        "company_id": company_id,
        "password_hash": hash_password(payload.password),
        "auth_provider": "local",
        "theme_preference": "light",
        "is_active": True,
        "is_verified": True,
        "created_at": now,
        "updated_at": now,
    }
    db["users"].insert_one(user_doc)

    token = create_access_token(
        user_id,
        {"company_id": company_id, "email": email_norm, "role": role},
    )
    if company_id:
        log_audit_event(
            company_id=company_id,
            actor_user_id=user_id,
            actor_email=email_norm,
            action="user_registered",
            resource_type="user",
            resource_id=user_id,
            details={"company_name": company_doc["name"], "role": role},
        )

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _safe_user(user_doc),
        "company": company_doc,
    }


@router.post("/login")
def login(payload: LoginRequest) -> Dict[str, Any]:
    db = get_database()
    email_norm = payload.email.lower().strip()
    user = db["users"].find_one({"email": email_norm})
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    actual_role = user.get("role", "hr")
    if payload.expected_role and actual_role != payload.expected_role:
        target_label = "HR Login" if actual_role == "hr" else "Candidate Login"
        raise HTTPException(
            status_code=403,
            detail=f"This account is registered as {actual_role.upper()}. Please sign in using {target_label}.",
        )

    company = db["companies"].find_one({"id": user["company_id"]}) if user.get("company_id") else None
    token = create_access_token(
        user["id"],
        {"company_id": user.get("company_id", ""), "email": email_norm, "role": actual_role},
    )
    if user.get("company_id"):
        log_audit_event(
            company_id=user["company_id"],
            actor_user_id=user["id"],
            actor_email=email_norm,
            action="user_logged_in",
            resource_type="user",
            resource_id=user["id"],
        )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _safe_user(user),
        "company": company,
    }


@router.post("/firebase")
def firebase_exchange(payload: FirebaseAuthRequest) -> Dict[str, Any]:
    """Verify Firebase ID token (when configured) and issue a HireRank session token."""
    decoded = verify_firebase_id_token(payload.id_token)
    if not decoded:
        raise HTTPException(
            status_code=400,
            detail="Firebase authentication is not configured on the server or the token is invalid. Use standard email/password login.",
        )
    db = get_database()
    email_norm = (decoded.get("email") or payload.email or "").lower().strip()
    if not email_norm:
        raise HTTPException(status_code=400, detail="Firebase token missing email claim.")

    user = db["users"].find_one({"email": email_norm})
    now = datetime.now(timezone.utc).isoformat()
    if not user:
        company_id = str(uuid.uuid4())
        user_id = str(uuid.uuid4())
        company_doc = {
            "id": company_id,
            "name": (payload.company_name or f"{email_norm.split('@')[0]} Organization").strip(),
            "industry": "Technology",
            "size": "11-50",
            "retention_days": 365,
            "blind_screening_mode": False,
            "default_weights": ScoringWeights().model_dump(),
            "created_at": now,
            "updated_at": now,
        }
        db["companies"].insert_one(company_doc)
        user = {
            "id": user_id,
            "email": email_norm,
            "full_name": payload.full_name or decoded.get("name") or email_norm.split("@")[0],
            "role_title": "HR Recruiter",
            "company_id": company_id,
            "firebase_uid": decoded.get("uid"),
            "auth_provider": "firebase",
            "theme_preference": "light",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        db["users"].insert_one(user)

    company = db["companies"].find_one({"id": user["company_id"]})
    token = create_access_token(user["id"], {"company_id": user["company_id"], "email": email_norm})
    return {"access_token": token, "token_type": "bearer", "user": _safe_user(user), "company": company}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest) -> Dict[str, Any]:
    db = get_database()
    email_norm = payload.email.lower().strip()
    user = db["users"].find_one({"email": email_norm})
    if not user:
        raise HTTPException(status_code=404, detail="No registered account found for this email address.")

    reset_token = create_reset_token(email_norm)
    if user.get("company_id"):
        log_audit_event(
            company_id=user["company_id"],
            actor_user_id=user["id"],
            actor_email=email_norm,
            action="password_reset_requested",
            resource_type="user",
            resource_id=user["id"],
        )
    return {
        "message": "Account verified. You can now set a new password.",
        "email": email_norm,
        "reset_token": reset_token,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest) -> Dict[str, Any]:
    db = get_database()
    email_norm = ""
    if payload.token:
        decoded = decode_token(payload.token)
        if decoded.get("type") != "password_reset":
            raise HTTPException(status_code=400, detail="Invalid password reset token.")
        email_norm = decoded.get("sub", "").lower().strip()
    elif payload.email:
        email_norm = payload.email.lower().strip()
    else:
        raise HTTPException(status_code=400, detail="Email or reset token is required.")

    user = db["users"].find_one({"email": email_norm})
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    now = datetime.now(timezone.utc).isoformat()
    db["users"].update_one(
        {"id": user["id"]},
        {
            "$set": {
                "password_hash": hash_password(payload.new_password),
                "is_active": True,
                "is_verified": True,
                "updated_at": now,
            }
        },
    )
    if user.get("company_id"):
        log_audit_event(
            company_id=user["company_id"],
            actor_user_id=user["id"],
            actor_email=email_norm,
            action="password_reset_completed",
            resource_type="user",
            resource_id=user["id"],
        )
    return {"message": "Password reset successfully. You can now sign in with your new password."}


@router.get("/me")
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    db = get_database()
    company = db["companies"].find_one({"id": current_user["company_id"]}) if current_user.get("company_id") else None
    return {"user": _safe_user(current_user), "company": company}


@router.put("/me")
def update_me(
    payload: UserProfileUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    updates: Dict[str, Any] = {"updated_at": datetime.now(timezone.utc).isoformat()}
    for field in ("full_name", "role_title", "phone", "theme_preference"):
        val = getattr(payload, field)
        if val is not None:
            updates[field] = val
    db["users"].update_one({"id": current_user["id"]}, {"$set": updates})
    updated = db["users"].find_one({"id": current_user["id"]})
    return {"user": _safe_user(updated)}


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(security_scheme),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    db = get_database()
    if credentials and credentials.credentials:
        db["revoked_tokens"].insert_one(
            {
                "id": str(uuid.uuid4()),
                "token": credentials.credentials,
                "user_id": current_user["id"],
                "revoked_at": datetime.now(timezone.utc).isoformat(),
            }
        )
    if current_user.get("company_id"):
        log_audit_event(
            company_id=current_user["company_id"],
            actor_user_id=current_user["id"],
            actor_email=current_user["email"],
            action="user_logged_out",
            resource_type="user",
            resource_id=current_user["id"],
        )
    return {"message": "Logged out successfully."}


@router.post("/candidate/invite-login")
def candidate_invite_login(payload: CandidateInviteLoginRequest) -> Dict[str, Any]:
    """Authenticate a candidate via an HR interview invitation link or access code."""
    raw_input = payload.invite_code.strip()
    # Extract access code if full invitation URL is pasted
    code = raw_input
    if "code=" in raw_input:
        code = raw_input.split("code=")[-1].split("&")[0].strip()
    elif "/" in raw_input:
        code = raw_input.rstrip("/").split("/")[-1].strip()

    db = get_database()
    invite = db["interview_invites"].find_one({"access_code": code})
    now = datetime.now(timezone.utc).isoformat()

    if not invite and code.upper() == "DEMO-INVITE-2026":
        invite = {
            "access_code": "DEMO-INVITE-2026",
            "job_title": "Python Backend Developer (Sample Assignment)",
            "candidate_name": payload.full_name or "Invited Candidate",
            "candidate_email": (payload.email or "candidate.invite@hirerank.demo").lower().strip(),
            "status": "invited",
        }

    if not invite:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired interview invitation link / access code.",
        )

    cand_email = (payload.email or invite.get("candidate_email") or f"{code.lower()}@invite.hirerank.local").lower().strip()
    cand_name = (payload.full_name or invite.get("candidate_name") or "Invited Candidate").strip()

    user = db["users"].find_one({"email": cand_email, "role": "candidate"})
    if not user:
        user_id = str(uuid.uuid4())
        user = {
            "id": user_id,
            "email": cand_email,
            "full_name": cand_name,
            "role": "candidate",
            "role_title": "Candidate",
            "company_id": "",
            "invite_code": code,
            "assigned_job_title": invite.get("job_title", "Assigned Interview"),
            "auth_provider": "invite_code",
            "theme_preference": "light",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        db["users"].insert_one(user)
    else:
        db["users"].update_one(
            {"id": user["id"]},
            {
                "$set": {
                    "invite_code": code,
                    "assigned_job_title": invite.get("job_title", "Assigned Interview"),
                    "updated_at": now,
                }
            },
        )
        user = db["users"].find_one({"id": user["id"]})

    token = create_access_token(
        user["id"],
        {"company_id": "", "email": cand_email, "role": "candidate", "invite_code": code},
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _safe_user(user),
        "company": None,
        "assigned_interview": {
            "access_code": code,
            "job_title": invite.get("job_title", "Assigned Interview"),
            "status": invite.get("status", "invited"),
        },
    }


@router.get("/candidate/portal")
def candidate_portal(current_user: Dict[str, Any] = Depends(require_candidate_user)) -> Dict[str, Any]:
    """Protected candidate-only endpoint returning only the candidate's own assignment status."""
    return {
        "candidate": _safe_user(current_user),
        "assigned_interview": {
            "job_title": current_user.get("assigned_job_title") or "Pending HR Assignment",
            "invite_code": current_user.get("invite_code"),
            "status": "ready_for_step_2",
        },
    }


@router.get("/guest/preview")
def guest_preview() -> Dict[str, Any]:
    """Read-only public product overview & fictional sample demonstration. Never accesses HR/MongoDB data."""
    return {
        "read_only": True,
        "product_overview": {
            "name": "HireRank AI",
            "tagline": "AI-Powered Recruitment & Interview Platform",
            "highlights": [
                "Transparent multi-criteria resume ranking (Skills, Experience, Projects, Education, JD Relevance)",
                "Bilingual English & Tamil resume parsing without fabricating missing facts",
                "Personalized resume-grounded AI voice interviews & structured evaluation rubrics",
                "Human-in-the-loop: HR always reviews and makes final hiring decisions",
            ],
        },
        "sample_resume_analysis": {
            "candidate_label": "Sample Candidate A (Public Demo)",
            "target_role": "AI Engineer",
            "match_score": 84.5,
            "domain_fit_label": "Strong Domain Match",
            "matched_skills": ["Python", "PyTorch", "NLP", "FastAPI", "Docker", "REST API"],
            "missing_required_skills": ["TensorFlow"],
            "missing_information": ["Certifications section not included in sample resume"],
            "score_breakdown": {
                "technical_skills": 86.0,
                "relevant_experience": 88.0,
                "project_experience": 82.0,
                "education_requirements": 95.0,
                "job_description_relevance": 74.0,
            },
            "summary": (
                "Sample demonstration showing 3.5 years of Python & NLP API development, "
                "two RAG/FastAPI projects, and transparent separation of unverified info vs skill gaps."
            ),
        },
        "sample_interview_demo": {
            "interviewer_persona": "Ava — AI Technical Interviewer (Female English Voice Demo)",
            "target_role": "AI Engineer",
            "turns": [
                {
                    "speaker": "AI Interviewer",
                    "question_type": "Project-Based",
                    "text": (
                        "Hello! I noticed on your resume that you built a FastAPI and PyTorch semantic search service. "
                        "Could you walk me through how you designed the embedding pipeline and handled latency?"
                    ),
                },
                {
                    "speaker": "Sample Candidate",
                    "question_type": "Response",
                    "text": (
                        "We batched document embeddings with Sentence Transformers, cached normalized vectors, "
                        "and served cosine similarity queries behind async FastAPI endpoints."
                    ),
                },
                {
                    "speaker": "AI Interviewer",
                    "question_type": "Follow-Up",
                    "text": (
                        "That makes sense. How did you evaluate retrieval quality when edge-case resumes lacked structured headings?"
                    ),
                },
            ],
            "sample_evaluation_rubric": {
                "technical_relevance": "9/10 — Grounded in actual caching & batching tradeoffs",
                "communication_clarity": "8.5/10 — Concise, structured architectural explanation",
                "protected_attributes_used": "None (blind & rubric-only assessment)",
            },
        },
    }
