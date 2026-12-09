"""Resume-Grounded AI Interview Question Generator, Follow-Up & Performance Analyzer."""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Optional

from app.core.config import get_settings


def _call_optional_llm(prompt: str, max_tokens: int = 500) -> Optional[str]:
    """Optional OpenAI-compatible LLM call when OPENAI_API_KEY is configured; never mandatory."""
    settings = get_settings()
    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return None
    try:
        import httpx

        url = f"{settings.OPENAI_BASE_URL.rstrip('/')}/chat/completions"
        resp = httpx.post(
            url,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": settings.OPENAI_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are Ava, a professional, friendly AI female technical interviewer. "
                            "Strictly use only evidence present in the candidate's resume and job description. "
                            "Never invent projects or experience. Never reference age, gender, race, caste, religion, or accent."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.3,
                "max_tokens": max_tokens,
            },
            timeout=12.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except Exception:
        return None
    return None


def generate_personalized_questions(
    candidate: Dict[str, Any],
    job: Dict[str, Any],
    max_questions: int = 6,
) -> List[Dict[str, Any]]:
    """Generate personalized Technical, Project, Experience, and Behavioral questions strictly from resume evidence."""
    cand_name = (candidate.get("full_name") or "there").split()[0]
    job_title = job.get("title", "this role")
    req_skills: List[str] = job.get("required_skills", []) or []
    cand_skills: List[str] = candidate.get("technical_skills", []) or []
    projects: List[Dict[str, Any]] = candidate.get("projects", []) or []
    work_exp: List[Dict[str, Any]] = candidate.get("work_experience", []) or []
    exp_years = candidate.get("total_experience_years")
    certs: List[str] = candidate.get("certifications", []) or []
    edu: List[Dict[str, str]] = candidate.get("education", []) or []

    cand_skills_lower = {s.lower() for s in cand_skills}
    matched_skills = [s for s in req_skills if s.lower() in cand_skills_lower]
    unmatched_req = [s for s in req_skills if s.lower() not in cand_skills_lower]

    # Try optional LLM first if OPENAI_API_KEY is configured
    llm_prompt = (
        f"Candidate Name: {cand_name}\n"
        f"Target Job: {job_title}\n"
        f"Required Skills: {', '.join(req_skills)}\n"
        f"Resume Skills: {', '.join(cand_skills)}\n"
        f"Resume Projects: {json.dumps([p.get('title_or_summary', '') for p in projects[:3]])}\n"
        f"Resume Experience: {json.dumps([w.get('summary', '') for w in work_exp[:3]])} (Years: {exp_years})\n"
        f"Return JSON array of {max_questions} objects with keys: category (Technical|Project|Experience|Behavioral), "
        f"question, expected_keywords (list of strings), evidence_source (exact skill/project/role from resume). "
        f"Do NOT invent any project or experience not listed above."
    )
    llm_raw = _call_optional_llm(llm_prompt, max_tokens=700)
    if llm_raw:
        try:
            cleaned = re.sub(r"^```(?:json)?|```$", "", llm_raw.strip(), flags=re.MULTILINE).strip()
            parsed = json.loads(cleaned)
            if isinstance(parsed, list) and len(parsed) >= 3:
                questions: List[Dict[str, Any]] = []
                for idx, item in enumerate(parsed[:max_questions], start=1):
                    questions.append(
                        {
                            "id": f"q{idx}",
                            "order": idx,
                            "category": item.get("category", "Technical"),
                            "question": item["question"],
                            "expected_keywords": item.get("expected_keywords", matched_skills[:4] or ["architecture", "design"]),
                            "evidence_source": item.get("evidence_source", job_title),
                            "is_followup": False,
                        }
                    )
                return questions
        except Exception:
            pass

    # Deterministic, evidence-grounded question generation (works offline, never fabricates facts)
    questions = []
    q_idx = 1

    # 1. Experience / Introduction question grounded in actual work history or education
    if work_exp:
        exp_snippet = work_exp[0].get("summary", "").strip()
        exp_note = f"{exp_years:g} years of experience" if exp_years is not None else "your work experience"
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Experience",
                "question": (
                    f"Hi {cand_name}, thanks for joining today! Looking at {exp_note} on your resume, "
                    f"specifically '{exp_snippet[:120]}', could you walk me through your core responsibilities "
                    f"and one technical decision you owned that relates to our {job_title} role?"
                ),
                "expected_keywords": (matched_skills[:3] or cand_skills[:3] or ["responsibility", "impact", "design"]),
                "evidence_source": exp_snippet[:120],
                "is_followup": False,
            }
        )
        q_idx += 1
    elif edu:
        edu_detail = edu[0].get("details") or edu[0].get("degree", "your academic background")
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Experience",
                "question": (
                    f"Hi {cand_name}, welcome to HireRank AI! Based on your background in '{edu_detail[:110]}', "
                    f"what hands-on engineering work or coursework best prepares you for this {job_title} position?"
                ),
                "expected_keywords": (matched_skills[:3] or cand_skills[:3] or ["problem", "solution", "testing"]),
                "evidence_source": edu_detail[:110],
                "is_followup": False,
            }
        )
        q_idx += 1
    else:
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Experience",
                "question": (
                    f"Hi {cand_name}, thanks for joining! Since detailed work history isn't listed on your resume, "
                    f"could you walk me through your practical background relevant to our {job_title} opening?"
                ),
                "expected_keywords": (req_skills[:3] or ["experience", "project", "build"]),
                "evidence_source": "Resume work experience not explicitly listed",
                "is_followup": False,
            }
        )
        q_idx += 1

    # 2. Project-based question strictly from resume projects
    if projects:
        proj = projects[0]
        p_text = proj.get("title_or_summary", "").strip()
        p_skills = proj.get("skills", []) or matched_skills[:3]
        stack_hint = f" using {', '.join(p_skills[:3])}" if p_skills else ""
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Project",
                "question": (
                    f"I noticed the project '{p_text[:130]}' on your resume{stack_hint}. "
                    f"Could you explain its architecture, how you implemented the core components, and the toughest technical challenge you solved?"
                ),
                "expected_keywords": [s.lower() for s in p_skills[:4]] + ["architecture", "challenge", "database", "api"],
                "evidence_source": p_text[:130],
                "is_followup": False,
            }
        )
        q_idx += 1
        if len(projects) > 1 and q_idx < max_questions:
            proj2 = projects[1]
            p2_text = proj2.get("title_or_summary", "").strip()
            questions.append(
                {
                    "id": f"q{q_idx}",
                    "order": q_idx,
                    "category": "Project",
                    "question": (
                        f"You also listed '{p2_text[:120]}'. How did you test, validate, or optimize performance in that project?"
                    ),
                    "expected_keywords": ["test", "performance", "latency", "accuracy", "validation"],
                    "evidence_source": p2_text[:120],
                    "is_followup": False,
                }
            )
            q_idx += 1

    # 3. Technical skill deep-dive grounded in matched skills (or candidate's actual listed skills)
    focus_skills = matched_skills[:2] or cand_skills[:2] or req_skills[:2]
    if focus_skills:
        sk1 = focus_skills[0]
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Technical",
                "question": (
                    f"Your resume highlights {sk1}. In a production {job_title} environment, "
                    f"what best practices, error-handling patterns, or tradeoffs do you prioritize when building with {sk1}?"
                ),
                "expected_keywords": [sk1.lower(), "error", "testing", "performance", "scalability", "design"],
                "evidence_source": f"Skill: {sk1}",
                "is_followup": False,
            }
        )
        q_idx += 1

    if len(focus_skills) > 1 and q_idx <= max_questions:
        sk2 = focus_skills[1]
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Technical",
                "question": (
                    f"How have you combined {sk2} with other technologies in your stack—such as "
                    f"{', '.join((matched_skills or cand_skills)[2:4]) or 'databases and APIs'}—to deliver reliable features?"
                ),
                "expected_keywords": [sk2.lower(), "api", "data", "integration", "reliability"],
                "evidence_source": f"Skill: {sk2}",
                "is_followup": False,
            }
        )
        q_idx += 1

    # 4. Certification or Gap-exploration question (never fabricating missing items)
    if certs and q_idx < max_questions:
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Technical",
                "question": (
                    f"You hold '{certs[0][:100]}'. How have you applied concepts from that certification to real problem-solving?"
                ),
                "expected_keywords": ["applied", "production", "security", "architecture", "cloud"],
                "evidence_source": f"Certification: {certs[0][:100]}",
                "is_followup": False,
            }
        )
        q_idx += 1
    elif unmatched_req and q_idx < max_questions:
        gap_skill = unmatched_req[0]
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Technical",
                "question": (
                    f"Our {job_title} role also works with {gap_skill}, which wasn't listed on your resume. "
                    f"Have you had any exposure to {gap_skill} or similar tools, and how do you ramp up on new technologies?"
                ),
                "expected_keywords": [gap_skill.lower(), "learn", "documentation", "project", "similar"],
                "evidence_source": f"Job requirement check: {gap_skill}",
                "is_followup": False,
            }
        )
        q_idx += 1

    # 5. Behavioral / Collaboration question
    if len(questions) < max_questions:
        questions.append(
            {
                "id": f"q{q_idx}",
                "order": q_idx,
                "category": "Behavioral",
                "question": (
                    "Tell me about a time you faced an unexpected bug, tight deadline, or conflicting technical opinion on a team. "
                    "How did you communicate and resolve it?"
                ),
                "expected_keywords": ["team", "communicate", "debug", "root cause", "resolved", "deadline"],
                "evidence_source": f"Role competency for {job_title}",
                "is_followup": False,
            }
        )

    return questions[:max_questions]


def evaluate_answer_and_followup(
    *,
    question_obj: Dict[str, Any],
    answer_text: str,
    job: Dict[str, Any],
    allow_followup: bool = True,
) -> Dict[str, Any]:
    """Evaluate a spoken/transcribed answer against rubrics and optionally generate a dynamic follow-up."""
    cleaned = (answer_text or "").strip()
    words = re.findall(r"[A-Za-z0-9\+\#\.]+", cleaned.lower())
    word_count = len(words)

    expected_kw = [k.lower() for k in (question_obj.get("expected_keywords") or [])]
    req_skills = [s.lower() for s in (job.get("required_skills") or [])]
    all_target_kw = set(expected_kw + req_skills)

    matched_terms = sorted({kw for kw in all_target_kw if kw in cleaned.lower()})

    # Heuristic rubric scoring (0-100), strictly content-based, zero demographic factors
    length_score = min(100.0, (word_count / 45.0) * 100.0) if word_count > 0 else 0.0
    kw_ratio = len(matched_terms) / max(1, min(4, len(all_target_kw))) if all_target_kw else 0.5
    kw_score = min(100.0, kw_ratio * 100.0)

    reasoning_markers = ["because", "tradeoff", "latency", "cache", "test", "scale", "architecture", "index", "async", "database", "error", "resolved", "implemented"]
    reasoning_hits = sum(1 for m in reasoning_markers if m in cleaned.lower())
    reasoning_score = min(100.0, 35.0 + reasoning_hits * 16.0) if word_count >= 8 else (20.0 if word_count > 0 else 0.0)

    technical_relevance = round(min(100.0, 0.55 * kw_score + 0.45 * length_score), 1)
    technical_knowledge = round(min(100.0, 0.65 * kw_score + 0.35 * reasoning_score), 1)
    problem_solving = round(min(100.0, 0.70 * reasoning_score + 0.30 * length_score), 1)
    communication_clarity = round(min(100.0, 0.75 * length_score + (25.0 if word_count >= 12 else 5.0)), 1)
    project_understanding = (
        round(min(100.0, 0.5 * technical_knowledge + 0.5 * problem_solving), 1)
        if question_obj.get("category") == "Project"
        else technical_relevance
    )

    overall_q = round(
        (technical_relevance + technical_knowledge + problem_solving + communication_clarity) / 4.0,
        1,
    )

    # Optional LLM enhancement if key configured
    llm_feedback = _call_optional_llm(
        f"Question ({question_obj.get('category')}): {question_obj.get('question')}\n"
        f"Candidate Answer: {cleaned}\n"
        f"Give a 2-sentence evidence-based assessment and, if depth is under 30 words or missing concrete tradeoffs, "
        f"one concise follow-up question. Return JSON: {{\"feedback\": \"...\", \"followup_question\": \"...\" or null}}",
        max_tokens=220,
    )
    feedback = ""
    followup_question: Optional[str] = None
    if llm_feedback:
        try:
            parsed = json.loads(re.sub(r"^```(?:json)?|```$", "", llm_feedback.strip(), flags=re.MULTILINE).strip())
            feedback = parsed.get("feedback", "")
            if allow_followup and parsed.get("followup_question"):
                followup_question = str(parsed["followup_question"]).strip()
        except Exception:
            pass

    if not feedback:
        if word_count == 0:
            feedback = "No spoken response recorded."
        elif overall_q >= 75:
            feedback = (
                f"Clear, relevant explanation referencing {', '.join(matched_terms[:4]) or 'practical implementation details'}."
            )
        elif overall_q >= 45:
            feedback = (
                "Relevant response, though adding concrete metrics, architecture tradeoffs, or edge-case handling would strengthen it."
            )
        else:
            feedback = "Brief response; limited technical depth or concrete examples provided."

    if allow_followup and followup_question is None and not question_obj.get("is_followup"):
        # Trigger dynamic follow-up if answer was brief or missed specific architecture/testing detail
        if 4 <= word_count < 26 or (question_obj.get("category") in {"Project", "Technical"} and reasoning_hits == 0):
            cat = question_obj.get("category", "Technical")
            if cat == "Project":
                followup_question = (
                    "Thank you. Could you share one specific bottleneck or failure case you encountered in that project and how you verified the fix?"
                )
            elif cat == "Experience":
                followup_question = (
                    "Got it — could you give a concrete technical example of how you measured success or reliability in that work?"
                )
            else:
                followup_question = (
                    "Could you walk through a concrete example or tradeoff you've faced with that technology in practice?"
                )

    return {
        "word_count": word_count,
        "matched_terms": matched_terms,
        "scores": {
            "technical_relevance": technical_relevance,
            "technical_knowledge": technical_knowledge,
            "problem_solving": problem_solving,
            "project_understanding": project_understanding,
            "communication_clarity": communication_clarity,
            "overall": overall_q,
        },
        "feedback": feedback,
        "followup_question": followup_question,
    }


def generate_interview_performance_report(
    *,
    session: Dict[str, Any],
    candidate: Dict[str, Any],
    job: Dict[str, Any],
) -> Dict[str, Any]:
    """Generate final evidence-based HR interview report (never auto-rejects)."""
    transcript: List[Dict[str, Any]] = session.get("transcript", []) or []
    answered = [t for t in transcript if not t.get("skipped") and (t.get("answer") or "").strip()]
    skipped = [t for t in transcript if t.get("skipped")]

    if not answered:
        return {
            "technical_answer_relevance": 0.0,
            "technical_knowledge": 0.0,
            "problem_solving_explanation": 0.0,
            "project_understanding": 0.0,
            "communication_clarity": 0.0,
            "overall_score": 0.0,
            "answered_count": 0,
            "skipped_count": len(skipped),
            "job_competency_evidence": [],
            "strengths": [],
            "areas_for_improvement": ["No spoken answers were completed during the session."],
            "suggested_learning_topics": (job.get("required_skills") or [])[:5],
            "hr_recommendation_note": "Pending HR review — no automatic hiring or rejection decision made.",
        }

    def _avg(key: str) -> float:
        vals = [float(t.get("evaluation", {}).get("scores", {}).get(key, 0.0)) for t in answered]
        return round(sum(vals) / len(vals), 1)

    rel = _avg("technical_relevance")
    know = _avg("technical_knowledge")
    prob = _avg("problem_solving")
    proj = _avg("project_understanding")
    comm = _avg("communication_clarity")
    overall = round((rel + know + prob + proj + comm) / 5.0, 1)

    evidence: List[str] = []
    for t in answered:
        terms = t.get("evaluation", {}).get("matched_terms", [])
        if terms:
            evidence.append(f"{t.get('category')}: Demonstrated familiarity with {', '.join(terms[:5])}.")
        if len(evidence) >= 5:
            break

    strengths: List[str] = []
    if rel >= 65:
        strengths.append("Answers directly addressed the role's technical requirements.")
    if prob >= 65:
        strengths.append("Articulated concrete reasoning, tradeoffs, or debugging steps.")
    if comm >= 65:
        strengths.append("Clear and structured verbal communication.")
    if proj >= 65 and candidate.get("projects"):
        strengths.append("Strong ownership and understanding of resume-listed projects.")
    if not strengths:
        strengths.append("Completed interview responses for HR review.")

    improvements: List[str] = []
    if know < 65:
        improvements.append("Provide deeper technical specifics (internals, edge cases, complexity, or testing).")
    if prob < 65:
        improvements.append("Explain architectural tradeoffs and root-cause debugging steps more explicitly.")
    if comm < 65:
        improvements.append("Elaborate responses with structured context -> action -> outcome examples.")
    if skipped:
        improvements.append(f"Skipped {len(skipped)} question(s) during the interview.")
    if not improvements:
        improvements.append("Continue deepening system-scale and production observability examples.")

    cand_skills_lower = {s.lower() for s in (candidate.get("technical_skills") or [])}
    missing_skills = [s for s in (job.get("required_skills") or []) if s.lower() not in cand_skills_lower]
    learning_topics = missing_skills[:5] if missing_skills else ["System Design & Production Tradeoffs", "Automated Testing Best Practices"]

    return {
        "technical_answer_relevance": rel,
        "technical_knowledge": know,
        "problem_solving_explanation": prob,
        "project_understanding": proj,
        "communication_clarity": comm,
        "overall_score": overall,
        "answered_count": len(answered),
        "skipped_count": len(skipped),
        "job_competency_evidence": evidence,
        "strengths": strengths,
        "areas_for_improvement": improvements,
        "suggested_learning_topics": learning_topics,
        "hr_recommendation_note": (
            "Assessment generated strictly from resume and spoken transcript evidence without demographic bias. "
            "HR must make the final hiring decision."
        ),
    }
