"""HireRank AI FastAPI Application Entrypoint."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, candidates, companies, interviews, jobs, rankings, reports, resumes, screening
from app.core.config import get_settings
from app.db.database import get_database

settings = get_settings()

app = FastAPI(
    title="HireRank AI API",
    description="Enterprise Bulk Resume Screening & Explainable Candidate Ranking SaaS Platform",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$" if settings.APP_ENV == "development" else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=api_prefix)
app.include_router(companies.router, prefix=api_prefix)
app.include_router(jobs.router, prefix=api_prefix)
app.include_router(resumes.router, prefix=api_prefix)
app.include_router(screening.router, prefix=api_prefix)
app.include_router(rankings.router, prefix=api_prefix)
app.include_router(candidates.router, prefix=api_prefix)
app.include_router(reports.router, prefix=api_prefix)
app.include_router(interviews.router, prefix=api_prefix)


@app.get("/health")
def health_check():
    db = get_database()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "database_mode": db.backend_mode,
    }
