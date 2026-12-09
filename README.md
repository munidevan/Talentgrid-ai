# HireRank AI

**Enterprise AI-Powered Bulk Resume Screening & Explainable Candidate Ranking Platform**

HireRank AI helps HR professionals and recruitment teams upload hundreds of resumes (PDF, DOCX, ZIP), match candidates against predefined or custom job descriptions, and inspect transparent, bias-audited candidate rankings.

---

## Key Features

- **11 Predefined Role Templates + Custom JD NLP Extractor**: AI Engineer, Machine Learning Engineer, Python Developer, Java Developer, Full Stack Developer, Frontend Developer, Backend Developer, Data Analyst, Data Scientist, DevOps Engineer, Software Engineer.
- **Bulk Upload & Duplicate Detection**: Drag-and-drop multiple PDF, DOCX, and ZIP files (up to 100 resumes per batch) with SHA-256 binary and normalized text deduplication.
- **Bilingual English & Tamil Resume Support**: Extracts contact info, technical skills, education, work experience, projects, and certifications across English and Tamil (`\u0B80-\u0BFF`) documents.
- **Explainable Ranking Engine**:
  - Configurable scoring weights (Default: Technical Skills 35%, Relevant Experience 25%, Projects 20%, Education 10%, JD Relevance 10%).
  - Clearly distinguishes **unverified/missing resume information** from **actual required skill gaps**.
  - Explicitly strips protected attributes (age, DOB, gender, caste, religion, disability) before scoring.
  - Supports HR rank overrides with mandatory recorded audit reasons.
  - Human-in-the-loop: AI never automatically hires or rejects candidates.
- **Candidate Comparison & Cross-Job Matching**: Side-by-side candidate matrix and single-resume matching across multiple open roles.
- **Reports, Exports & Compliance**: Formatted Excel (`.xlsx`), PDF (`.pdf`) candidate reports, blind screening mode, data deletion controls, and full audit logs.

---

## Architecture & Folder Structure

```text
├── .env.example
├── docker-compose.yml
├── README.md
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   ├── core/          # Settings, JWT/bcrypt security, optional Firebase verification
│   │   ├── db/            # MongoDB repository + local JSON-backed Mongo-compatible fallback
│   │   ├── models/        # Pydantic v2 schemas
│   │   ├── services/      # PDF/DOCX/ZIP parser, Tamil+English NLP, ranking, Excel/PDF reports
│   │   ├── workers/       # Celery + Redis screening worker + BackgroundTasks fallback
│   │   └── api/           # FastAPI REST routers (auth, companies, jobs, resumes, screening, rankings, candidates, reports)
│   └── tests/
│       └── test_hirerank_e2e.py
└── frontend/
    ├── Dockerfile
    ├── nginx.conf
    ├── package.json
    ├── tailwind.config.js
    └── src/
        ├── context/       # AuthContext, ThemeContext (dark/light mode)
        ├── components/    # AppLayout, ProtectedRoute, StatusBadge
        ├── lib/           # Typed REST API client & XHR upload progress
        └── pages/         # All 15 SaaS pages
```

---

## Local Setup Instructions

### 1. Environment Configuration
Copy `.env.example` to `.env` at the project root and `frontend/.env.example` to `frontend/.env`.

### 2. Backend Setup (FastAPI + Python)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# Optional NLP models for enhanced accuracy:
# python -m spacy download en_core_web_sm
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> **Open-Source & Local Fallbacks**:
> - **AI/ML**: Uses `SentenceTransformer` (`all-MiniLM-L6-v2`) and `spaCy` when installed, with a built-in zero-cost TF-cosine semantic similarity + bilingual NLP extractor fallback so no paid API keys are ever required.
> - **MongoDB**: Connects to `MONGO_URI` via `pymongo`. When `ALLOW_LOCAL_DB_FALLBACK=true` and local `mongod` is not running, it automatically uses a thread-safe persistent JSON store (`./data/local_db.json`).
> - **Redis / Celery**: Dispatches screening batches to Celery when Redis is reachable; otherwise executes asynchronously via FastAPI `BackgroundTasks`.
> - **Firebase Auth**: Supports Firebase ID token exchange (`POST /api/v1/auth/firebase`) when `FIREBASE_PROJECT_ID` / `FIREBASE_CREDENTIALS_JSON` are configured, alongside built-in JWT + bcrypt authentication.

### 3. Frontend Setup (React + TypeScript + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 4. Docker Compose (Full Stack with MongoDB & Redis)
```bash
docker compose up --build
```

### 5. Running Backend Integration Tests
```bash
cd backend
pytest -v
```

---

## Deployment Guide

- **Frontend (Vercel)**:
  1. Import the repository in Vercel and set **Root Directory** to `frontend`.
  2. Build Command: `npm run build`, Output Directory: `dist`.
  3. Add Environment Variable `VITE_API_BASE_URL=https://your-backend-url.onrender.com/api/v1`.
- **Backend (Render)**:
  1. Create a **Web Service** pointing to `backend/` with Build Command `pip install -r requirements.txt` and Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
  2. Configure MongoDB Atlas (`MONGO_URI`), Redis (`REDIS_URL`), `SECRET_KEY`, and `CORS_ORIGINS`.
  3. Optionally add a Render **Background Worker** running `celery -A app.workers.celery_app.celery_app worker --loglevel=info`.
