"""Pydantic schemas for requests, responses, and database documents."""

import re
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


class ScoringWeights(BaseModel):
    technical_skills: float = Field(default=35.0, ge=0, le=100)
    relevant_experience: float = Field(default=25.0, ge=0, le=100)
    project_experience: float = Field(default=20.0, ge=0, le=100)
    education_requirements: float = Field(default=10.0, ge=0, le=100)
    job_description_relevance: float = Field(default=10.0, ge=0, le=100)

    def normalized(self) -> "ScoringWeights":
        total = (
            self.technical_skills
            + self.relevant_experience
            + self.project_experience
            + self.education_requirements
            + self.job_description_relevance
        )
        if total <= 0:
            return ScoringWeights()
        factor = 100.0 / total
        return ScoringWeights(
            technical_skills=round(self.technical_skills * factor, 2),
            relevant_experience=round(self.relevant_experience * factor, 2),
            project_experience=round(self.project_experience * factor, 2),
            education_requirements=round(self.education_requirements * factor, 2),
            job_description_relevance=round(self.job_description_relevance * factor, 2),
        )


# ---- Auth & User Schemas ----

UserRole = Literal["hr", "candidate"]


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=6, max_length=128)
    company_name: Optional[str] = Field(default=None, max_length=160)
    role_title: str = Field(default="HR Recruiter", max_length=100)
    role: UserRole = "hr"

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        norm = v.strip().lower()
        if not EMAIL_REGEX.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class VerifyOTPRequest(BaseModel):
    email: str
    otp: str = Field(..., min_length=6, max_length=6)
    purpose: Literal["email_verification", "password_reset"] = "email_verification"

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        norm = v.strip().lower()
        if not EMAIL_REGEX.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm

    @field_validator("otp")
    @classmethod
    def validate_otp_digits(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise ValueError("OTP must be a 6-digit numeric code.")
        return cleaned


class ResendOTPRequest(BaseModel):
    email: str
    purpose: Literal["email_verification", "password_reset"] = "email_verification"

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        norm = v.strip().lower()
        if not EMAIL_REGEX.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class LoginRequest(BaseModel):
    email: str
    password: str
    expected_role: Optional[UserRole] = None


class CandidateInviteLoginRequest(BaseModel):
    invite_code: str = Field(..., min_length=4, max_length=300)
    email: Optional[str] = None
    full_name: Optional[str] = None


class FirebaseAuthRequest(BaseModel):
    id_token: str
    email: Optional[str] = None
    full_name: Optional[str] = None
    company_name: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: str) -> str:
        norm = v.strip().lower()
        if not EMAIL_REGEX.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class ResetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=6, max_length=128)
    token: Optional[str] = None
    email: Optional[str] = None

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v == "":
            return None
        norm = v.strip().lower()
        if not EMAIL_REGEX.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    role_title: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=40)
    theme_preference: Optional[Literal["light", "dark", "system"]] = None


class CompanyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    industry: Optional[str] = Field(default=None, max_length=120)
    size: Optional[str] = Field(default=None, max_length=60)
    website: Optional[str] = Field(default=None, max_length=200)
    location: Optional[str] = Field(default=None, max_length=160)
    retention_days: Optional[int] = Field(default=None, ge=7, le=3650)
    default_weights: Optional[ScoringWeights] = None
    blind_screening_mode: Optional[bool] = None


# ---- Job Schemas ----

class JobCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    role_type: Literal["predefined", "custom"] = "custom"
    predefined_role_key: Optional[str] = None
    department: str = Field(default="Engineering", max_length=100)
    location: str = Field(default="Remote / Hybrid", max_length=120)
    employment_type: str = Field(default="Full-time", max_length=60)
    description: str = Field(..., min_length=10)
    required_skills: List[str] = Field(default_factory=list)
    optional_skills: List[str] = Field(default_factory=list)
    required_experience_years: float = Field(default=0.0, ge=0, le=40)
    education_requirements: List[str] = Field(default_factory=list)
    responsibilities: List[str] = Field(default_factory=list)
    weights: Optional[ScoringWeights] = None
    status: Literal["open", "paused", "closed"] = "open"


class JobUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    department: Optional[str] = None
    location: Optional[str] = None
    employment_type: Optional[str] = None
    description: Optional[str] = None
    required_skills: Optional[List[str]] = None
    optional_skills: Optional[List[str]] = None
    required_experience_years: Optional[float] = Field(default=None, ge=0, le=40)
    education_requirements: Optional[List[str]] = None
    responsibilities: Optional[List[str]] = None
    weights: Optional[ScoringWeights] = None
    status: Optional[Literal["open", "paused", "closed"]] = None


class JobExtractRequest(BaseModel):
    title: Optional[str] = None
    description: str = Field(..., min_length=10)


# ---- Screening & Ranking Schemas ----

class ScreeningStartRequest(BaseModel):
    job_id: str
    resume_ids: Optional[List[str]] = None
    batch_id: Optional[str] = None
    weights: Optional[ScoringWeights] = None


class RerankRequest(BaseModel):
    weights: ScoringWeights


class RankOverrideRequest(BaseModel):
    override_rank: int = Field(..., ge=1)
    reason: str = Field(..., min_length=3, max_length=500)


class CandidateCompareRequest(BaseModel):
    job_id: str
    candidate_ids: List[str] = Field(..., min_length=2, max_length=6)


class MultiJobCompareRequest(BaseModel):
    candidate_id: str
    job_ids: Optional[List[str]] = None


# ---- HR Decision Schemas ----

CandidateStatus = Literal["pending_review", "shortlisted", "in_review", "rejected", "hired"]


class HRDecisionRequest(BaseModel):
    job_id: Optional[str] = None
    status: Optional[CandidateStatus] = None
    note: Optional[str] = Field(default=None, max_length=2000)
    action: Literal["shortlist", "mark_for_review", "reject", "add_note", "change_status", "hire"]
