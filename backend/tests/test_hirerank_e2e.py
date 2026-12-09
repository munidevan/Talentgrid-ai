"""End-to-end integration tests for HireRank AI Backend."""

from __future__ import annotations

import io
import os
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

try:
    import pytest
except ImportError:
    pytest = None  # type: ignore
from fastapi.testclient import TestClient

# Configure isolated test environment (direct registration/reset without OTP)
TEST_TMP = tempfile.mkdtemp(prefix="hirerank_test_")
os.environ["APP_ENV"] = "development"
os.environ["ALLOW_LOCAL_DB_FALLBACK"] = "true"
os.environ["MONGO_DB_NAME"] = f"hirerank_test_{uuid.uuid4().hex[:8]}"
os.environ["LOCAL_DB_PATH"] = str(Path(TEST_TMP) / "test_db.json")
os.environ["UPLOAD_DIR"] = str(Path(TEST_TMP) / "uploads")
os.environ["SECRET_KEY"] = "test-secret-key-hirerank-ai-32-bytes"

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.db.database import reset_database_cache  # noqa: E402
from app.main import app  # noqa: E402
from app.services.report_generator import _build_minimal_pdf  # noqa: E402


def _register_and_verify(client: TestClient, payload: dict) -> dict:
    reg = client.post("/api/v1/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    reg_json = reg.json()
    assert "access_token" in reg_json
    return reg_json


def _make_pdf_bytes(lines: list[str]) -> bytes:
    """Generate a valid readable PDF in memory."""
    return _build_minimal_pdf(lines)


def _make_docx_bytes(lines: list[str]) -> bytes:
    """Generate a valid minimal DOCX (OOXML ZIP) in memory."""
    escaped = "\n".join(
        f"<w:p><w:r><w:t>{line.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')}</w:t></w:r></w:p>"
        for line in lines
    )
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{escaped}</w:body>"
        "</w:document>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        "</Relationships>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


def _make_client():
    get_settings.cache_clear()
    reset_database_cache()
    return TestClient(app)


if pytest is not None:
    @pytest.fixture(scope="module")
    def client():
        with _make_client() as c:
            yield c


def test_full_recruitment_pipeline_e2e(client: TestClient):
    # 1. Health check
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # 2. Register & Verify HR user via Email OTP
    reg_data = _register_and_verify(
        client,
        {
            "full_name": "Ananya Sharma",
            "email": "ananya@hirerank.test",
            "password": "StrongPassword123",
            "company_name": "HireRank Enterprise Corp",
            "role_title": "Head of Talent",
        },
    )
    token = reg_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Verify predefined roles (all 11)
    roles_res = client.get("/api/v1/jobs/predefined-roles")
    assert roles_res.status_code == 200
    assert len(roles_res.json()["roles"]) == 11

    # 4. Extract custom JD requirements via NLP
    jd_extract = client.post(
        "/api/v1/jobs/extract-requirements",
        headers=headers,
        json={
            "title": "AI Backend Engineer",
            "description": (
                "We need an AI Engineer with 3+ years of experience in Python, FastAPI, PyTorch, NLP, "
                "and Docker. Nice to have: Redis and MongoDB. Bachelor's degree in Computer Science."
            ),
        },
    )
    assert jd_extract.status_code == 200
    extracted = jd_extract.json()
    assert "Python" in extracted["required_skills"]
    assert extracted["required_experience_years"] == 3.0

    # 5. Create two jobs (AI Engineer + Python Developer)
    job_ai = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={
            "title": "Senior AI Engineer",
            "role_type": "predefined",
            "predefined_role_key": "ai_engineer",
            "description": "Build production NLP and LLM systems in Python, PyTorch, FastAPI, Docker.",
        },
    )
    assert job_ai.status_code == 201
    job_ai_id = job_ai.json()["id"]

    job_py = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={
            "title": "Python Backend Developer",
            "role_type": "predefined",
            "predefined_role_key": "python_developer",
            "description": "Build REST APIs with Python, FastAPI, PostgreSQL, and Docker.",
        },
    )
    assert job_py.status_code == 201
    job_py_id = job_py.json()["id"]

    # 6. Build real PDF, DOCX, and ZIP resumes (including Tamil + English text & duplicate test)
    strong_pdf = _make_pdf_bytes(
        [
            "Karthik Subramanian",
            "Email: karthik.ai@example.com | Phone: +91 9876543210",
            "Age: 29 | Gender: Male",
            "Experience: 4 years of experience as Senior AI Engineer (2022 - 2026)",
            "Skills: Python, PyTorch, TensorFlow, NLP, LLMs, FastAPI, Docker, REST API, RAG",
            "Education: Master of Technology in Computer Science, 2021",
            "Projects: Built enterprise RAG and NLP resume ranking engine with Python and PyTorch.",
            "Certifications: AWS Certified Machine Learning Specialty",
        ]
    )
    bilingual_docx = _make_docx_bytes(
        [
            "Meenakshi Sundaram",
            "Email: meenakshi@example.com",
            "திறன்கள்",
            "Python, SQL, Pandas, பைதான், இயந்திர கற்றல்",
            "அனுபவம்: 2 years experience in Data Analysis",
            "Education: B.Tech Information Technology, 2023",
            "திட்டங்கள்: Built sales analytics dashboard using Python and SQL.",
        ]
    )
    minimal_pdf = _make_pdf_bytes(
        [
            "Arjun Rao",
            "Skills: HTML, CSS, JavaScript",
        ]
    )

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("arjun_rao.pdf", minimal_pdf)
        zf.writestr("karthik_dup.pdf", strong_pdf)  # Exact duplicate of strong_pdf!

    upload_res = client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files=[
            ("files", ("karthik.pdf", strong_pdf, "application/pdf")),
            ("files", ("meenakshi_tamil.docx", bilingual_docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
            ("files", ("bundle.zip", zip_buf.getvalue(), "application/zip")),
        ],
    )
    assert upload_res.status_code == 200
    up_data = upload_res.json()
    assert up_data["summary"]["uploaded_count"] == 3
    assert up_data["summary"]["duplicate_count"] == 1

    # 7. Run AI screening batch on Senior AI Engineer
    screen_res = client.post(
        "/api/v1/screening/start",
        headers=headers,
        json={"job_id": job_ai_id},
    )
    assert screen_res.status_code == 200
    batch_id = screen_res.json()["batch_id"]

    batch_status = client.get(f"/api/v1/screening/batches/{batch_id}", headers=headers)
    assert batch_status.status_code == 200
    assert batch_status.json()["status"] == "completed"
    assert batch_status.json()["processed_count"] == 3

    # 8. Verify rankings order & explainability
    rank_res = client.get(f"/api/v1/rankings/job/{job_ai_id}", headers=headers)
    assert rank_res.status_code == 200
    rankings = rank_res.json()["rankings"]
    assert len(rankings) == 3
    assert rankings[0]["candidate_name"] == "Karthik Subramanian"
    assert rankings[0]["match_score"] > rankings[1]["match_score"]
    assert rankings[1]["match_score"] >= rankings[2]["match_score"]
    # Verify missing_information distinguishes missing education/experience on minimal_pdf
    arjun_rank = [r for r in rankings if r["candidate_name"] == "Arjun Rao"][0]
    assert len(arjun_rank["missing_information"]) >= 2
    assert len(arjun_rank["missing_required_skills"]) >= 5

    # Verify Tamil detection on Meenakshi
    meenakshi_id = [r["candidate_id"] for r in rankings if r["candidate_name"] == "Meenakshi Sundaram"][0]
    meenakshi_detail = client.get(f"/api/v1/candidates/{meenakshi_id}", headers=headers).json()
    assert "Tamil" in meenakshi_detail["candidate"]["languages"]
    assert "Python" in meenakshi_detail["candidate"]["technical_skills"]

    # 9. HR Rank Override with reason
    override_res = client.post(
        f"/api/v1/rankings/{arjun_rank['id']}/override",
        headers=headers,
        json={"override_rank": 2, "reason": "Strong referral from frontend architecture team"},
    )
    assert override_res.status_code == 200
    reranked = client.get(f"/api/v1/rankings/job/{job_ai_id}", headers=headers).json()["rankings"]
    assert [r["candidate_name"] for r in reranked][1] == "Arjun Rao"

    # 10. Recalculate weights
    recalc = client.post(
        f"/api/v1/rankings/job/{job_ai_id}/recalculate",
        headers=headers,
        json={
            "weights": {
                "technical_skills": 50,
                "relevant_experience": 20,
                "project_experience": 15,
                "education_requirements": 5,
                "job_description_relevance": 10,
            }
        },
    )
    assert recalc.status_code == 200

    # 11. Compare candidates side-by-side & compare one resume across multiple jobs
    karthik_id = rankings[0]["candidate_id"]
    cmp_cands = client.post(
        "/api/v1/candidates/compare",
        headers=headers,
        json={"job_id": job_ai_id, "candidate_ids": [karthik_id, meenakshi_id]},
    )
    assert cmp_cands.status_code == 200
    assert len(cmp_cands.json()["comparison"]) == 2

    cmp_jobs = client.post(
        "/api/v1/rankings/compare-across-jobs",
        headers=headers,
        json={"candidate_id": karthik_id, "job_ids": [job_ai_id, job_py_id]},
    )
    assert cmp_jobs.status_code == 200
    assert len(cmp_jobs.json()["job_matches"]) == 2

    # 12. HR Decisions (shortlist + note)
    dec_res = client.post(
        f"/api/v1/candidates/{karthik_id}/decisions",
        headers=headers,
        json={"action": "shortlist", "job_id": job_ai_id, "note": "Schedule technical round"},
    )
    assert dec_res.status_code == 200
    assert dec_res.json()["candidate"]["hr_status"] == "shortlisted"

    # 13. Reports, Excel & PDF exports, Audit logs
    dash = client.get("/api/v1/reports/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["metrics"]["shortlisted_candidates"] == 1

    xlsx = client.get(f"/api/v1/reports/job/{job_ai_id}/export/excel", headers=headers)
    assert xlsx.status_code == 200
    assert xlsx.content[:2] == b"PK"

    pdf = client.get(f"/api/v1/reports/job/{job_ai_id}/export/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.content[:5] == b"%PDF-"

    logs = client.get("/api/v1/reports/audit-logs", headers=headers)
    assert logs.status_code == 200
    assert len(logs.json()["audit_logs"]) >= 5

    # 14. Direct Forgot/Reset password & logout flow (no OTP)
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "ananya@hirerank.test"})
    assert forgot.status_code == 200
    reset_token = forgot.json()["reset_token"]

    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "NewPassword456"},
    )
    assert reset.status_code == 200

    # Login with new bcrypt-updated password succeeds
    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "ananya@hirerank.test", "password": "NewPassword456", "expected_role": "hr"},
    )
    assert new_login.status_code == 200

    logout = client.post("/api/v1/auth/logout", headers=headers)
    assert logout.status_code == 200
    me_after = client.get("/api/v1/auth/me", headers=headers)
    assert me_after.status_code == 401


def test_domain_matching_accuracy(client: TestClient):
    reg_data = _register_and_verify(
        client,
        {
            "full_name": "Domain Tester",
            "email": "domain@hirerank.test",
            "password": "Password123",
            "company_name": "Domain QA Corp",
        },
    )
    headers = {"Authorization": f"Bearer {reg_data['access_token']}"}

    job_py = client.post(
        "/api/v1/jobs",
        headers=headers,
        json={
            "title": "Python Developer",
            "role_type": "predefined",
            "predefined_role_key": "python_developer",
            "description": "Python Developer with FastAPI, Django, SQL, PostgreSQL, REST API, Git.",
        },
    ).json()

    py_pdf = _make_pdf_bytes(
        [
            "Divya Krishnan",
            "Email: divya.py@example.com",
            "Experience: 3 years as Python Developer (2023 - 2026)",
            "Skills: Python, FastAPI, Django, SQL, PostgreSQL, REST API, Git, Docker, Redis",
            "Education: B.E Computer Science, 2022",
            "Projects: Built REST API services using Python, FastAPI, and PostgreSQL.",
        ]
    )
    java_pdf = _make_pdf_bytes(
        [
            "Ramesh Babu",
            "Email: ramesh.java@example.com",
            "Experience: 6 years as Senior Java Developer (2020 - 2026)",
            "Skills: Java, Spring Boot, Microservices, Maven, Hibernate, Kafka",
            "Education: B.Tech Information Technology, 2019",
            "Projects: Enterprise banking microservices in Java and Spring Boot.",
        ]
    )

    up = client.post(
        "/api/v1/resumes/upload",
        headers=headers,
        files=[
            ("files", ("divya_py.pdf", py_pdf, "application/pdf")),
            ("files", ("ramesh_java.pdf", java_pdf, "application/pdf")),
        ],
    )
    assert up.status_code == 200
    assert up.json()["summary"]["uploaded_count"] == 2

    scr = client.post("/api/v1/screening/start", headers=headers, json={"job_id": job_py["id"]})
    assert scr.status_code == 200

    ranks = client.get(f"/api/v1/rankings/job/{job_py['id']}", headers=headers).json()["rankings"]
    assert len(ranks) == 2
    assert ranks[0]["candidate_name"] == "Divya Krishnan"
    assert ranks[0]["domain_fit_label"] == "Strong Domain Match"
    assert ranks[1]["candidate_name"] == "Ramesh Babu"
    assert "Java Developer" in (ranks[1].get("domain_fit_label") or "")


def test_role_based_auth_and_guest_preview(client: TestClient):
    # 1. Guest preview is public & read-only, contains sample demo only
    guest = client.get("/api/v1/auth/guest/preview")
    assert guest.status_code == 200
    g_data = guest.json()
    assert g_data["read_only"] is True
    assert g_data["product_overview"]["tagline"] == "AI-Powered Recruitment & Interview Platform"
    assert "sample_resume_analysis" in g_data
    assert "sample_interview_demo" in g_data

    # 2. Candidate registration with Email OTP + cross-role check + HR endpoint blocking
    cand_reg = _register_and_verify(
        client,
        {
            "full_name": "Candidate One",
            "email": "cand1@hirerank.test",
            "password": "Password123",
            "role": "candidate",
        },
    )
    cand_token = cand_reg["access_token"]
    cand_headers = {"Authorization": f"Bearer {cand_token}"}
    assert cand_reg["user"]["role"] == "candidate"

    # Candidate cannot log into HR login endpoint
    wrong_role_login = client.post(
        "/api/v1/auth/login",
        json={"email": "cand1@hirerank.test", "password": "Password123", "expected_role": "hr"},
    )
    assert wrong_role_login.status_code == 403

    # Candidate can access candidate portal, but is blocked from HR routes
    portal = client.get("/api/v1/auth/candidate/portal", headers=cand_headers)
    assert portal.status_code == 200
    assert client.get("/api/v1/jobs", headers=cand_headers).status_code == 403
    assert client.get("/api/v1/resumes", headers=cand_headers).status_code == 403
    assert client.get("/api/v1/candidates", headers=cand_headers).status_code == 403
    assert client.get("/api/v1/reports/dashboard", headers=cand_headers).status_code == 403

    # 3. Candidate invite code login
    invite_res = client.post(
        "/api/v1/auth/candidate/invite-login",
        json={"invite_code": "https://hirerank.local/login/candidate?code=DEMO-INVITE-2026"},
    )
    assert invite_res.status_code == 200
    inv_headers = {"Authorization": f"Bearer {invite_res.json()['access_token']}"}
    assert invite_res.json()["user"]["role"] == "candidate"
    assert client.get("/api/v1/auth/candidate/portal", headers=inv_headers).status_code == 200
    assert client.get("/api/v1/jobs", headers=inv_headers).status_code == 403


def test_voice_interview_and_job_matching_e2e(client: TestClient):
    # 1. HR registers, creates job, uploads resume
    hr_reg = _register_and_verify(
        client,
        {
            "full_name": "HR Interview Owner",
            "email": "hrvoice@hirerank.test",
            "password": "Password123",
            "company_name": "VoiceTest Corp",
        },
    )
    hr_headers = {"Authorization": f"Bearer {hr_reg['access_token']}"}

    job = client.post(
        "/api/v1/jobs",
        headers=hr_headers,
        json={
            "title": "Python Backend Developer",
            "role_type": "predefined",
            "predefined_role_key": "python_developer",
            "description": "FastAPI, PostgreSQL, Docker, REST APIs, Redis.",
        },
    ).json()

    cand_pdf = _make_pdf_bytes(
        [
            "Ananya Subramanian",
            "Email: ananya.voice@example.com",
            "Phone: +91 9876501234",
            "Experience: 4 years as Backend Python Developer at CloudScale (2022 - 2026)",
            "Technical Skills: Python, FastAPI, PostgreSQL, Redis, Docker, REST API, pytest",
            "Education: B.Tech Computer Science, Anna University, 2021",
            "Projects: Built Real-Time Document Indexing Engine using FastAPI, Redis queues, and PostgreSQL.",
            "Certifications: AWS Certified Developer - Associate",
        ]
    )
    up = client.post(
        "/api/v1/resumes/upload",
        headers=hr_headers,
        files=[("files", ("ananya_backend.pdf", cand_pdf, "application/pdf"))],
    )
    assert up.status_code == 200
    assert up.json()["summary"]["uploaded_count"] == 1

    scr = client.post("/api/v1/screening/start", headers=hr_headers, json={"job_id": job["id"]})
    assert scr.status_code == 200
    ranks = client.get(f"/api/v1/rankings/job/{job['id']}", headers=hr_headers).json()["rankings"]
    assert len(ranks) == 1
    cand_id = ranks[0]["candidate_id"]

    # 2. AI Job Matching Search across uploaded resumes
    match_res = client.post(
        "/api/v1/rankings/match-search",
        headers=hr_headers,
        json={
            "predefined_role_key": "python_developer",
            "skills_filter": ["Python", "FastAPI", "PostgreSQL"],
            "min_experience_years": 2,
            "project_keyword": "Document Indexing",
            "semantic_query": "FastAPI Redis PostgreSQL backend engineer",
        },
    )
    assert match_res.status_code == 200
    matches = match_res.json()["matches"]
    assert len(matches) == 1
    assert matches[0]["candidate_name"] == "Ananya Subramanian"
    assert matches[0]["match_percentage"] > 50
    assert matches[0]["semantic_relevance"] is not None

    # 3. HR creates unique voice interview session & link
    sess_res = client.post(
        "/api/v1/interviews/sessions",
        headers=hr_headers,
        json={"candidate_id": cand_id, "job_id": job["id"], "max_questions": 4},
    )
    assert sess_res.status_code == 200
    sess_payload = sess_res.json()
    session_id = sess_payload["session"]["id"]
    token = sess_payload["session_token"]
    assert sess_payload["invite_path"] == f"/interview/{token}"
    assert len(sess_payload["session"]["questions"]) >= 3

    # Verify questions reference actual resume content
    q_blob = " ".join(q["question"] for q in sess_payload["session"]["questions"]).lower()
    assert "document indexing" in q_blob or "fastapi" in q_blob or "python" in q_blob

    # 4. Candidate accesses interview link without HR auth, must consent before answering
    acc = client.get(f"/api/v1/interviews/access/{token}")
    assert acc.status_code == 200
    assert acc.json()["consent_given"] is False

    q1 = acc.json()["current_question"]
    blocked_ans = client.post(
        f"/api/v1/interviews/access/{token}/answer",
        json={"question_id": q1["id"], "answer_text": "Too early", "skipped": False},
    )
    assert blocked_ans.status_code == 403

    consent = client.post(
        f"/api/v1/interviews/access/{token}/consent",
        json={"consented": True, "voice_preference": "Microsoft Aria Online (Natural)"},
    )
    assert consent.status_code == 200
    assert consent.json()["consent_given"] is True

    # 5. Candidate completes interview (answers + skips) until completion
    curr = consent.json()
    step = 0
    while curr["status"] != "completed" and curr.get("current_question"):
        q = curr["current_question"]
        if step == 1:
            ans_res = client.post(
                f"/api/v1/interviews/access/{token}/answer",
                json={"question_id": q["id"], "answer_text": "", "skipped": True},
            )
        else:
            ans_res = client.post(
                f"/api/v1/interviews/access/{token}/answer",
                json={
                    "question_id": q["id"],
                    "answer_text": (
                        "In our Real-Time Document Indexing Engine we used FastAPI async workers, "
                        "Redis queues for reliability, PostgreSQL indexing for query latency, "
                        "and automated pytest error handling tests for throughput."
                    ),
                    "skipped": False,
                },
            )
        assert ans_res.status_code == 200
        curr = ans_res.json()["session"]
        step += 1
        assert step < 12

    assert curr["status"] == "completed"
    assert curr["report_summary"] is not None
    assert curr["report_summary"]["overall_score"] > 0

    # 6. HR views completed interview report & downloads PDF report
    hr_list = client.get("/api/v1/interviews/sessions", headers=hr_headers)
    assert hr_list.status_code == 200
    listed = [s for s in hr_list.json()["sessions"] if s["id"] == session_id]
    assert len(listed) == 1
    assert listed[0]["status"] == "completed"
    assert listed[0]["report"]["overall_score"] > 0
    assert "HR must make the final hiring decision" in listed[0]["report"]["hr_recommendation_note"]

    pdf_res = client.get(f"/api/v1/interviews/sessions/{session_id}/pdf", headers=hr_headers)
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")

    # 7. Logged-in candidate self-starts interview by uploading resume + choosing role
    cand_reg = _register_and_verify(
        client,
        {
            "full_name": "Self Start Candidate",
            "email": "selfstart@hirerank.test",
            "password": "Password123",
            "role": "candidate",
        },
    )
    cand_headers = {"Authorization": f"Bearer {cand_reg['access_token']}"}
    self_start = client.post(
        "/api/v1/interviews/candidate/self-start",
        headers=cand_headers,
        data={"role_key": "python_developer"},
        files={"file": ("ananya_backend.pdf", cand_pdf, "application/pdf")},
    )
    assert self_start.status_code == 200
    assert self_start.json()["session_token"]
    assert self_start.json()["job_match"]["match_score"] > 0

    # Candidate cannot delete HR interview sessions
    assert client.delete(f"/api/v1/interviews/sessions/{session_id}", headers=cand_headers).status_code == 403
    assert client.delete(f"/api/v1/interviews/sessions/{session_id}", headers=hr_headers).status_code == 200


if __name__ == "__main__":
    with _make_client() as test_client:
        test_full_recruitment_pipeline_e2e(test_client)
        test_domain_matching_accuracy(test_client)
        test_role_based_auth_and_guest_preview(test_client)
        test_voice_interview_and_job_matching_e2e(test_client)
    print("ALL HIRERANK AI E2E ASSERTIONS PASSED")
