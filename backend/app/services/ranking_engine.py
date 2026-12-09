"""Transparent, Explainable AI Candidate Ranking Engine."""

from __future__ import annotations

from collections import Counter
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from app.models.schemas import ScoringWeights
from app.services.ai_analyzer import SKILL_TAXONOMY, extract_skills
from app.services.predefined_roles import PREDEFINED_ROLES

_ST_MODEL = None
_ST_CHECKED = False


def _get_sentence_transformer():
    global _ST_MODEL, _ST_CHECKED
    if _ST_CHECKED:
        return _ST_MODEL
    _ST_CHECKED = True
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        _ST_MODEL = SentenceTransformer("all-MiniLM-L6-v2")
    except Exception:
        _ST_MODEL = None
    return _ST_MODEL


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9\+\#\.]+|[\u0B80-\u0BFF]+", text.lower())


def compute_semantic_similarity(text_a: str, text_b: str) -> Tuple[float, str]:
    """Compute similarity between 0.0 and 1.0 using SentenceTransformers or TF-cosine fallback."""
    if not text_a.strip() or not text_b.strip():
        return 0.0, "empty"

    model = _get_sentence_transformer()
    if model is not None:
        try:
            emb = model.encode([text_a[:2500], text_b[:2500]], normalize_embeddings=True)
            sim = float((emb[0] * emb[1]).sum())
            return max(0.0, min(1.0, sim)), "sentence-transformers"
        except Exception:
            pass

    # Deterministic TF-IDF/cosine similarity fallback (works offline on any platform)
    tokens_a = _tokenize(text_a)
    tokens_b = _tokenize(text_b)
    if not tokens_a or not tokens_b:
        return 0.0, "tfidf-fallback"

    tf_a = Counter(tokens_a)
    tf_b = Counter(tokens_b)
    vocab = set(tf_a.keys()) | set(tf_b.keys())

    # Sublinear TF weighting
    vec_a = {w: 1.0 + math.log(tf_a[w]) for w in tf_a}
    vec_b = {w: 1.0 + math.log(tf_b[w]) for w in tf_b}

    dot = sum(vec_a.get(w, 0.0) * vec_b.get(w, 0.0) for w in vocab)
    norm_a = math.sqrt(sum(v * v for v in vec_a.values()))
    norm_b = math.sqrt(sum(v * v for v in vec_b.values()))
    if norm_a == 0 or norm_b == 0:
        return 0.0, "tfidf-fallback"
    return max(0.0, min(1.0, dot / (norm_a * norm_b))), "tfidf-fallback"


def score_candidate_against_job(
    analysis: Dict[str, Any],
    job: Dict[str, Any],
    weights: Optional[ScoringWeights] = None,
) -> Dict[str, Any]:
    """Score a parsed candidate against a job description with full explainability."""
    w = (weights or ScoringWeights(**(job.get("weights") or {}))).normalized()

    candidate_skills = set(analysis.get("technical_skills", []))
    candidate_skills_lower = {s.lower() for s in candidate_skills}

    req_skills: List[str] = job.get("required_skills", []) or []
    opt_skills: List[str] = job.get("optional_skills", []) or []

    matched_required = [s for s in req_skills if s.lower() in candidate_skills_lower]
    missing_required = [s for s in req_skills if s.lower() not in candidate_skills_lower]
    matched_optional = [s for s in opt_skills if s.lower() in candidate_skills_lower]

    # 1. Technical Skills Score (0..100)
    if req_skills:
        req_ratio = len(matched_required) / len(req_skills)
        opt_bonus = (len(matched_optional) / max(1, len(opt_skills))) * 0.15 if opt_skills else 0.0
        skills_score = min(100.0, round((req_ratio * 0.90 + opt_bonus) * 100.0, 2))
    else:
        skills_score = 70.0 if candidate_skills else 20.0

    # 2. Relevant Experience Score (0..100) — weighted by actual domain relevance
    req_years = float(job.get("required_experience_years", 0.0) or 0.0)
    cand_years = analysis.get("total_experience_years")
    work_entries = analysis.get("work_experience", [])
    unverified_gaps: List[str] = list(analysis.get("missing_information", []))

    exp_blob = " ".join(w.get("summary", "") for w in work_entries).lower()
    cand_text_lower = (analysis.get("sanitized_text") or "").lower()
    title_tokens = [
        t for t in re.findall(r"[a-z0-9\+\#]+", (job.get("title") or "").lower())
        if len(t) >= 2 and t not in {"senior", "junior", "lead", "engineer", "developer"}
    ]
    title_hits = sum(1 for t in title_tokens if t in exp_blob or t in cand_text_lower)
    title_factor = (title_hits / max(1, len(title_tokens))) if title_tokens else 0.5
    skill_factor = (len(matched_required) / len(req_skills)) if req_skills else 0.6
    domain_alignment = min(1.0, (skill_factor * 0.75) + (title_factor * 0.25))

    if cand_years is not None:
        if req_years <= 0:
            raw_exp_score = min(100.0, 65.0 + cand_years * 7.0)
        elif cand_years >= req_years:
            raw_exp_score = min(100.0, 85.0 + min(15.0, (cand_years - req_years) * 5.0))
        else:
            raw_exp_score = max(15.0, (cand_years / req_years) * 85.0)
        # Scale by domain alignment so unrelated-domain years do not inflate score
        exp_score = round(raw_exp_score * (0.20 + 0.80 * domain_alignment), 2)
    elif work_entries:
        exp_score = round(45.0 * (0.25 + 0.75 * domain_alignment), 2)
        if "Work experience duration or history not explicitly stated" not in unverified_gaps:
            unverified_gaps.append("Exact years of work experience not explicitly quantified (unverified)")
    else:
        exp_score = 0.0 if req_years > 0 else 40.0

    # 3. Project Experience Score (0..100)
    projects = analysis.get("projects", [])
    if projects:
        proj_skills = set()
        for p in projects:
            for s in p.get("skills", []):
                proj_skills.add(s.lower())
        req_lower = {s.lower() for s in req_skills}
        overlap = len(proj_skills & req_lower) / max(1, len(req_lower)) if req_lower else (0.5 if proj_skills else 0.2)
        proj_count_factor = min(1.0, len(projects) / 3.0)
        project_score = min(100.0, round((proj_count_factor * 55.0) + (overlap * 45.0), 2))
    else:
        # Check if sanitized text mentions project keywords inside experience
        raw_lower = (analysis.get("sanitized_text") or "").lower()
        if "project" in raw_lower or "திட்டம்" in raw_lower:
            project_score = 45.0
        else:
            project_score = 0.0

    # 4. Education Requirements Score (0..100)
    edu_entries = analysis.get("education", [])
    job_edu_reqs = job.get("education_requirements", []) or []
    if edu_entries:
        edu_text = " ".join(e.get("degree", "") + " " + e.get("details", "") for e in edu_entries).lower()
        has_phd = "phd" in edu_text or "doctorate" in edu_text
        has_masters = "master" in edu_text or "m.tech" in edu_text or "m.sc" in edu_text or "mca" in edu_text
        has_bachelors = "bachelor" in edu_text or "b.tech" in edu_text or "b.e" in edu_text or "b.sc" in edu_text or "tamil" in edu_text
        req_text = " ".join(job_edu_reqs).lower()
        if "phd" in req_text and not has_phd:
            edu_score = 60.0 if has_masters else 40.0
        elif "master" in req_text and not (has_masters or has_phd):
            edu_score = 70.0 if has_bachelors else 40.0
        elif has_phd or has_masters or has_bachelors:
            edu_score = 95.0
        else:
            edu_score = 75.0
    else:
        edu_score = 0.0

    # 5. Job Description Semantic Relevance Score (0..100)
    jd_blob = f"{job.get('title', '')}\n{job.get('description', '')}\n{' '.join(job.get('responsibilities', []))}"
    cand_blob = analysis.get("sanitized_text", "")
    sim_val, sim_engine = compute_semantic_similarity(jd_blob, cand_blob)
    # Rescale cosine similarity (typical relevant resumes fall in 0.15..0.65 TF-IDF or 0.35..0.85 ST)
    if sim_engine == "sentence-transformers":
        jd_relevance_score = round(min(100.0, max(0.0, (sim_val - 0.15) / 0.65 * 100.0)), 2)
    else:
        jd_relevance_score = round(min(100.0, max(0.0, (sim_val / 0.55) * 100.0)), 2)

    weighted_total = round(
        (skills_score * (w.technical_skills / 100.0))
        + (exp_score * (w.relevant_experience / 100.0))
        + (project_score * (w.project_experience / 100.0))
        + (edu_score * (w.education_requirements / 100.0))
        + (jd_relevance_score * (w.job_description_relevance / 100.0)),
        2,
    )

    # Skill gap vs missing info distinction
    explanation_lines: List[str] = []
    if req_skills:
        explanation_lines.append(
            f"Matched {len(matched_required)}/{len(req_skills)} required technical skills"
            + (f" ({', '.join(matched_required[:6])})." if matched_required else ".")
        )
    if missing_required:
        explanation_lines.append(
            f"Skill gap — required skills not evidenced in resume: {', '.join(missing_required[:6])}."
        )
    if cand_years is not None:
        explanation_lines.append(
            f"Stated/inferred experience is {cand_years:g} yrs vs {req_years:g} yrs requested."
        )
    else:
        explanation_lines.append(
            "Experience duration could not be verified from the resume (unverified information, not assumed as 0 skill)."
        )
    if not edu_entries:
        explanation_lines.append("Education qualifications were not mentioned in the resume.")
    if projects:
        explanation_lines.append(f"Found {len(projects)} project(s) demonstrating applied skills.")

    # Identify best-fit role across predefined domains for HR transparency
    best_fit_role = job.get("title", "")
    best_fit_ratio = (len(matched_required) / len(req_skills)) if req_skills else 0.0
    for role in PREDEFINED_ROLES:
        r_req = role.get("required_skills", [])
        if not r_req:
            continue
        r_ratio = sum(1 for s in r_req if s.lower() in candidate_skills_lower) / len(r_req)
        if r_ratio > best_fit_ratio + 0.15:
            best_fit_ratio = r_ratio
            best_fit_role = role["title"]

    target_ratio = (len(matched_required) / len(req_skills)) if req_skills else 0.5
    if weighted_total >= 70 and target_ratio >= 0.5:
        domain_fit_label = "Strong Domain Match"
    elif weighted_total >= 45 and target_ratio >= 0.25:
        domain_fit_label = "Partial Domain Match"
    elif best_fit_role and best_fit_role.lower() != (job.get("title") or "").lower() and best_fit_ratio >= 0.4:
        domain_fit_label = f"Different Domain (Best fit: {best_fit_role})"
    else:
        domain_fit_label = "Low Domain Match"

    return {
        "match_score": weighted_total,
        "domain_fit_label": domain_fit_label,
        "best_fit_role": best_fit_role,
        "weights_used": w.model_dump(),
        "score_breakdown": {
            "technical_skills": round(skills_score, 2),
            "relevant_experience": round(exp_score, 2),
            "project_experience": round(project_score, 2),
            "education_requirements": round(edu_score, 2),
            "job_description_relevance": round(jd_relevance_score, 2),
        },
        "matched_skills": matched_required,
        "matched_optional_skills": matched_optional,
        "missing_required_skills": missing_required,
        "missing_information": list(dict.fromkeys(unverified_gaps)),
        "similarity_engine": sim_engine,
        "explanation": " ".join(explanation_lines),
    }
