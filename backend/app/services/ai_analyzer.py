"""AI/NLP Resume Analysis & Job Requirement Extraction Engine (English + Tamil)."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


# Curated multi-domain technical skills taxonomy with canonical casing and aliases
SKILL_TAXONOMY: Dict[str, List[str]] = {
    "Python": ["python", "py", "python3"],
    "Java": ["java", "core java", "j2ee", "jdk"],
    "JavaScript": ["javascript", "js", "es6", "ecmascript"],
    "TypeScript": ["typescript", "ts"],
    "React": ["react", "react.js", "reactjs"],
    "Next.js": ["next.js", "nextjs"],
    "Angular": ["angular", "angularjs"],
    "Vue.js": ["vue", "vue.js", "vuejs"],
    "HTML": ["html", "html5"],
    "CSS": ["css", "css3"],
    "Tailwind CSS": ["tailwind", "tailwindcss", "tailwind css"],
    "Framer Motion": ["framer motion", "framer-motion"],
    "Node.js": ["node.js", "nodejs", "node js"],
    "Express.js": ["express", "express.js", "expressjs"],
    "FastAPI": ["fastapi", "fast api"],
    "Django": ["django", "drf", "django rest framework"],
    "Flask": ["flask"],
    "Spring Boot": ["spring boot", "springboot", "spring framework", "spring"],
    "Microservices": ["microservices", "microservice"],
    "REST API": ["rest api", "restful", "rest apis", "restful api"],
    "GraphQL": ["graphql"],
    "SQL": ["sql", "t-sql", "pl/sql"],
    "PostgreSQL": ["postgresql", "postgres"],
    "MySQL": ["mysql"],
    "MongoDB": ["mongodb", "mongo"],
    "Redis": ["redis"],
    "Celery": ["celery"],
    "Docker": ["docker", "dockerfile", "containerization"],
    "Kubernetes": ["kubernetes", "k8s"],
    "AWS": ["aws", "amazon web services", "ec2", "s3", "lambda"],
    "GCP": ["gcp", "google cloud", "google cloud platform"],
    "Azure": ["azure", "microsoft azure"],
    "Terraform": ["terraform", "iac"],
    "CI/CD": ["ci/cd", "cicd", "github actions", "jenkins", "gitlab ci"],
    "Linux": ["linux", "ubuntu", "bash", "shell scripting"],
    "Git": ["git", "github", "gitlab", "bitbucket"],
    "Machine Learning": ["machine learning", "ml", "supervised learning", "unsupervised learning"],
    "Deep Learning": ["deep learning", "dl", "neural networks", "cnn", "rnn", "transformers"],
    "NLP": ["nlp", "natural language processing", "spacy", "nltk", "text mining"],
    "LLMs": ["llm", "llms", "large language models", "gpt", "openai", "llama", "gemini"],
    "RAG": ["rag", "retrieval augmented generation"],
    "LangChain": ["langchain"],
    "Hugging Face": ["hugging face", "huggingface", "transformers library"],
    "PyTorch": ["pytorch", "torch"],
    "TensorFlow": ["tensorflow", "tf", "keras"],
    "Scikit-learn": ["scikit-learn", "sklearn", "scikit learn"],
    "Sentence Transformers": ["sentence transformers", "sentence-transformers", "embeddings"],
    "Vector Databases": ["vector database", "vector databases", "pinecone", "qdrant", "milvus", "chroma", "faiss"],
    "Pandas": ["pandas"],
    "NumPy": ["numpy"],
    "XGBoost": ["xgboost"],
    "MLOps": ["mlops", "mlflow", "kubeflow"],
    "Spark": ["spark", "pyspark", "apache spark"],
    "Kafka": ["kafka", "apache kafka"],
    "Power BI": ["power bi", "powerbi"],
    "Tableau": ["tableau"],
    "Excel": ["excel", "microsoft excel", "ms excel"],
    "Data Visualization": ["data visualization", "matplotlib", "seaborn", "plotly", "recharts"],
    "Statistics": ["statistics", "statistical analysis", "probability", "hypothesis testing", "a/b testing"],
    "Data Structures": ["data structures", "dsa"],
    "Algorithms": ["algorithms", "problem solving"],
    "Pytest": ["pytest", "unit testing", "automated testing"],
    "JUnit": ["junit"],
    "Maven": ["maven", "gradle"],
    "Hibernate": ["hibernate", "jpa"],
    "Firebase": ["firebase", "firebase auth", "firestore"],
    "Nginx": ["nginx"],
    "Ansible": ["ansible"],
    "Prometheus": ["prometheus"],
    "Grafana": ["grafana"],
    "Feature Engineering": ["feature engineering"],
    "R": ["r programming", "rstudio"],
}

# Tamil-to-canonical skill/domain keywords for bilingual Tamil + English resume support
TAMIL_SKILL_ALIASES: Dict[str, List[str]] = {
    "Python": ["பைதான்"],
    "Java": ["ஜாவா"],
    "SQL": ["எஸ்க்யூஎல்", "தரவுத்தளம்"],
    "Machine Learning": ["இயந்திர கற்றல்"],
    "Deep Learning": ["ஆழ்ந்த கற்றல்"],
    "NLP": ["இயற்கை மொழி செயலாக்கம்"],
    "Data Visualization": ["தரவு காட்சிப்படுத்தல்"],
    "Statistics": ["புள்ளியியல்"],
    "React": ["ரியாக்ட்"],
    "Docker": ["டாக்கர்"],
}

TAMIL_SECTION_HEADERS = {
    "skills": ["திறன்கள்", "தொழில்நுட்ப திறன்கள்", "தகுதிகள்"],
    "experience": ["அனுபவம்", "பணி அனுபவம்", "வேலை அனுபவம்"],
    "education": ["கல்வி", "கல்வித் தகுதி", "படிப்பு"],
    "projects": ["திட்டங்கள்", "முக்கிய திட்டங்கள்"],
    "certifications": ["சான்றிதழ்கள்", "பயிற்சி சான்றிதழ்கள்"],
}

ENGLISH_SECTION_HEADERS = {
    "skills": ["skills", "technical skills", "core competencies", "technologies", "tech stack"],
    "experience": ["experience", "work experience", "employment history", "professional experience", "career history"],
    "education": ["education", "academic background", "qualifications", "educational qualifications"],
    "projects": ["projects", "key projects", "academic projects", "personal projects"],
    "certifications": ["certifications", "certificates", "licenses & certifications", "courses"],
    "summary": ["summary", "profile", "objective", "about me", "professional summary"],
}

# Protected characteristics patterns stripped from scoring/feature evaluation
PROTECTED_ATTRIBUTE_PATTERNS = [
    r"\b(?:age|dob|date of birth|gender|sex|male|female|marital status|married|single|religion|caste|community|nationality|disability|handicap|photograph)\b\s*[:\-].*",
    r"(?:வயது|பிறந்த தேதி|பாலினம்|சாதி|மதம்|திருமண நிலை)\s*[:\-].*",
]

DEGREE_PATTERNS = [
    (r"\b(ph\.?d|doctorate|doctor of philosophy)\b", "PhD / Doctorate"),
    (r"\b(m\.?tech|m\.?e\.?|m\.?s\.?|m\.?sc|mca|mba|master(?:'s)?(?:\s+of\s+[a-z\s]+)?)\b", "Master's Degree"),
    (r"\b(b\.?tech|b\.?e\.?|b\.?s\.?|b\.?sc|bca|bachelor(?:'s)?(?:\s+of\s+[a-z\s]+)?)\b", "Bachelor's Degree"),
    (r"\b(diploma|associate degree|polytechnic)\b", "Diploma / Associate"),
    (r"(முதுகலை|இளங்கலை|பட்டப்படிப்பு|பொறியியல் பட்டம்)", "University Degree (Tamil)"),
]

_SPACY_NLP = None
_SPACY_CHECKED = False


def _get_spacy_nlp():
    global _SPACY_NLP, _SPACY_CHECKED
    if _SPACY_CHECKED:
        return _SPACY_NLP
    _SPACY_CHECKED = True
    try:
        import spacy  # type: ignore

        try:
            _SPACY_NLP = spacy.load("en_core_web_sm")
        except Exception:
            _SPACY_NLP = spacy.blank("en")
    except Exception:
        _SPACY_NLP = None
    return _SPACY_NLP


def detect_languages(text: str) -> List[str]:
    langs: List[str] = []
    if re.search(r"[\u0B80-\u0BFF]", text):
        langs.append("Tamil")
    if re.search(r"[A-Za-z]{3,}", text):
        langs.append("English")
    return langs or ["Unknown"]


def sanitize_protected_attributes(text: str) -> str:
    """Remove lines containing protected demographic attributes before scoring."""
    cleaned = text
    for pattern in PROTECTED_ATTRIBUTE_PATTERNS:
        cleaned = re.sub(pattern, " ", cleaned, flags=re.IGNORECASE | re.MULTILINE)
    return cleaned


def extract_skills(text: str) -> List[str]:
    lowered = text.lower()
    found: List[str] = []
    for canonical, aliases in SKILL_TAXONOMY.items():
        matched = False
        for alias in aliases:
            if len(alias) <= 2:
                if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", lowered):
                    matched = True
                    break
            else:
                if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", lowered):
                    matched = True
                    break
        if not matched and canonical in TAMIL_SKILL_ALIASES:
            for t_alias in TAMIL_SKILL_ALIASES[canonical]:
                if t_alias in text:
                    matched = True
                    break
        if matched:
            found.append(canonical)
    return sorted(set(found))


def _split_sections(text: str) -> Dict[str, List[str]]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    sections: Dict[str, List[str]] = {"header": []}
    current_section = "header"

    all_headers: Dict[str, List[str]] = {}
    for k, vals in ENGLISH_SECTION_HEADERS.items():
        all_headers[k] = vals + TAMIL_SECTION_HEADERS.get(k, [])

    for line in lines:
        matched_section: Optional[str] = None
        inline_content: Optional[str] = None

        if ":" in line:
            prefix, rest = line.split(":", 1)
            norm_prefix = prefix.strip().lower()
            if len(norm_prefix) <= 32:
                for sec_name, candidates in all_headers.items():
                    if any(norm_prefix == c for c in candidates):
                        matched_section = sec_name
                        inline_content = rest.strip() or None
                        break

        if not matched_section and len(line) <= 48:
            norm = re.sub(r"[:\-–—_]+$", "", line.strip().lower())
            for sec_name, candidates in all_headers.items():
                if any(norm == c or norm.startswith(c + " ") for c in candidates):
                    matched_section = sec_name
                    break

        if matched_section:
            current_section = matched_section
            sections.setdefault(current_section, [])
            if inline_content:
                sections[current_section].append(inline_content)
        else:
            sections.setdefault(current_section, []).append(line)
    return sections


def extract_contact_details(text: str, filename: str = "") -> Dict[str, Optional[str]]:
    email_match = re.search(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", text)
    phone_match = re.search(r"(?:\+?\d{1,3}[\s\-]?)?(?:\(?\d{3,5}\)?[\s\-]?)?\d{3,5}[\s\-]?\d{4,5}", text)
    linkedin_match = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_\-]+", text, re.IGNORECASE)
    github_match = re.search(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_\-]+", text, re.IGNORECASE)

    # Location heuristics (only if explicitly labeled or recognizable city/country line)
    loc_match = re.search(
        r"(?:Location|Address|City|இடம்)\s*[:\-]\s*([A-Za-z\u0B80-\u0BFF ,.\-]{2,60})",
        text,
        re.IGNORECASE,
    )

    # Name extraction: first non-contact line or spaCy PERSON entity; never invent
    name: Optional[str] = None
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    for line in lines[:6]:
        if any(tok in line.lower() for tok in ["resume", "curriculum vitae", "cv", "@", "http", "phone", "email", "mobile", "location"]):
            continue
        if re.search(r"\d{5,}", line):
            continue
        cleaned = re.sub(r"^(?:name|பெயர்)\s*[:\-]\s*", "", line, flags=re.IGNORECASE).strip()
        words = cleaned.split()
        if 1 <= len(words) <= 5 and len(cleaned) <= 60:
            name = cleaned
            break

    if not name:
        nlp = _get_spacy_nlp()
        if nlp is not None and nlp.has_pipe("ner"):
            doc = nlp("\n".join(lines[:10]))
            for ent in doc.ents:
                if ent.label_ == "PERSON" and 2 <= len(ent.text.split()) <= 4:
                    name = ent.text.strip()
                    break

    if not name and filename:
        # Use cleaned filename only as display fallback label, marked transparently
        stem = re.sub(r"[_\-]+", " ", PathStem(filename)).strip()
        if stem:
            name = f"{stem} (from filename)"

    phone_val = phone_match.group(0).strip() if phone_match else None
    if phone_val and len(re.sub(r"\D", "", phone_val)) < 8:
        phone_val = None

    return {
        "name": name,
        "email": email_match.group(0).strip() if email_match else None,
        "phone": phone_val,
        "location": loc_match.group(1).strip() if loc_match else None,
        "linkedin": linkedin_match.group(0).strip() if linkedin_match else None,
        "github": github_match.group(0).strip() if github_match else None,
    }


def PathStem(filename: str) -> str:
    base = filename.replace("\\", "/").split("/")[-1]
    if "." in base:
        return ".".join(base.split(".")[:-1])
    return base


def extract_education(text: str, sections: Dict[str, List[str]]) -> List[Dict[str, str]]:
    edu_lines = sections.get("education", [])
    search_pool = edu_lines if edu_lines else text.splitlines()
    entries: List[Dict[str, str]] = []
    seen = set()

    for line in search_pool:
        line_s = line.strip()
        if not line_s:
            continue
        matched_degree = None
        for pattern, label in DEGREE_PATTERNS:
            if re.search(pattern, line_s, re.IGNORECASE):
                matched_degree = label
                break
        if matched_degree or (edu_lines and any(k in line_s.lower() for k in ["university", "college", "institute", "school", "கல்லூரி", "பல்கலை"])):
            year_m = re.search(r"\b(19\d{2}|20\d{2})\b", line_s)
            key = line_s.lower()
            if key not in seen:
                seen.add(key)
                entries.append(
                    {
                        "degree": matched_degree or "Academic Qualification",
                        "details": line_s[:220],
                        "year": year_m.group(1) if year_m else "",
                    }
                )
    return entries[:8]


def extract_experience(text: str, sections: Dict[str, List[str]]) -> Tuple[List[Dict[str, str]], Optional[float]]:
    exp_lines = sections.get("experience", [])
    entries: List[Dict[str, str]] = []

    # Explicit years mentioned e.g. "4.5 years of experience", "3+ yrs", "5 ஆண்டுகள் அனுபவம்"
    explicit_years: List[float] = []
    for m in re.finditer(
        r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?|ஆண்டுகள்|வருடங்கள்)(?:\s+of)?(?:\s+[a-z]+){0,3}\s*(?:experience|அனுபவம்)?",
        text,
        re.IGNORECASE,
    ):
        try:
            val = float(m.group(1))
            if 0 < val <= 45:
                explicit_years.append(val)
        except ValueError:
            pass

    # Date ranges inside experience section e.g. 2020 - 2023 or 2021 - Present
    range_years = 0.0
    target_text = "\n".join(exp_lines) if exp_lines else text
    for m in re.finditer(r"\b(20\d{2}|19\d{2})\s*[-–to]+\s*(20\d{2}|present|current|till date)\b", target_text, re.IGNORECASE):
        start_y = int(m.group(1))
        end_raw = m.group(2).lower()
        end_y = 2026 if end_raw in {"present", "current", "till date"} else int(end_raw)
        if 0 <= end_y - start_y <= 35:
            range_years += max(0.5, float(end_y - start_y))

    for line in exp_lines:
        if len(line) > 8 and not line.startswith("•") and len(entries) < 10:
            if any(k in line.lower() for k in ["engineer", "developer", "analyst", "scientist", "intern", "manager", "lead", "architect", "consultant", "20", "19"]):
                entries.append({"summary": line[:240]})
        elif len(entries) == 0 and len(line) > 10:
            entries.append({"summary": line[:240]})

    total_years: Optional[float] = None
    if explicit_years:
        total_years = round(max(explicit_years), 1)
    elif range_years > 0:
        total_years = round(min(range_years, 40.0), 1)

    return entries, total_years


def extract_projects(sections: Dict[str, List[str]]) -> List[Dict[str, Any]]:
    proj_lines = sections.get("projects", [])
    projects: List[Dict[str, Any]] = []
    for line in proj_lines:
        clean = line.lstrip("•-* ").strip()
        if len(clean) < 6:
            continue
        skills = extract_skills(clean)
        projects.append({"title_or_summary": clean[:240], "skills": skills})
        if len(projects) >= 8:
            break
    return projects


def extract_certifications(text: str, sections: Dict[str, List[str]]) -> List[str]:
    cert_lines = sections.get("certifications", [])
    certs: List[str] = []
    for line in cert_lines:
        clean = line.lstrip("•-* ").strip()
        if len(clean) >= 4:
            certs.append(clean[:180])
    if not certs:
        for line in text.splitlines():
            if re.search(r"\b(certified|certification|aws certified|google cloud|azure fundamentals|coursera|udemy|pmp)\b", line, re.IGNORECASE):
                certs.append(line.strip()[:180])
    return list(dict.fromkeys(certs))[:8]


def extract_job_requirements_from_jd(description: str, title: Optional[str] = None) -> Dict[str, Any]:
    """NLP extraction of required/optional skills, experience, education, and responsibilities from custom JD."""
    combined = f"{title or ''}\n{description}"
    all_skills = extract_skills(combined)

    # Split required vs preferred/optional based on surrounding sentence context
    required_skills: List[str] = []
    optional_skills: List[str] = []
    lines = [l.strip() for l in description.splitlines() if l.strip()]
    segments = [seg.strip() for seg in re.split(r"[\n\.\;]+", description) if seg.strip()]
    optional_zone = False
    for seg in segments:
        low = seg.lower()
        if any(w in low for w in ["nice to have", "preferred", "optional", "bonus", "is a plus", "a plus"]):
            optional_zone = True
        elif any(w in low for w in ["required", "must have", "mandatory", "qualifications", "responsibilities"]):
            optional_zone = False
        seg_skills = extract_skills(seg)
        for sk in seg_skills:
            if optional_zone and sk not in required_skills:
                if sk not in optional_skills:
                    optional_skills.append(sk)
            else:
                if sk not in required_skills:
                    required_skills.append(sk)

    for sk in all_skills:
        if sk not in required_skills and sk not in optional_skills:
            required_skills.append(sk)

    # Experience years
    exp_years = 0.0
    m = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", combined, re.IGNORECASE)
    if m:
        exp_years = float(m.group(1))

    # Education
    edu_reqs: List[str] = []
    for line in lines:
        if any(re.search(p, line, re.IGNORECASE) for p, _ in DEGREE_PATTERNS) or "degree" in line.lower():
            edu_reqs.append(line.lstrip("•-* ").strip()[:180])
    if not edu_reqs:
        edu_reqs = ["Bachelor's degree in Computer Science or related field (if applicable)"]

    # Responsibilities
    responsibilities: List[str] = []
    in_resp = False
    for line in lines:
        low = line.lower()
        if "responsibilit" in low or "what you will do" in low or "duties" in low:
            in_resp = True
            continue
        if any(h in low for h in ["requirements", "qualifications", "skills", "nice to have", "benefits"]):
            in_resp = False
        if in_resp or line.startswith(("-", "•", "*")):
            cleaned = line.lstrip("•-* ").strip()
            if len(cleaned) >= 12:
                responsibilities.append(cleaned[:220])

    return {
        "required_skills": required_skills[:18],
        "optional_skills": [s for s in optional_skills if s not in required_skills][:12],
        "required_experience_years": exp_years,
        "education_requirements": edu_reqs[:5],
        "responsibilities": responsibilities[:8],
    }


def analyze_resume_text(raw_text: str, filename: str = "") -> Dict[str, Any]:
    """Extract structured candidate facts from resume text without inventing missing info."""
    sanitized_text = sanitize_protected_attributes(raw_text)
    languages = detect_languages(raw_text)
    sections = _split_sections(sanitized_text)
    contact = extract_contact_details(sanitized_text, filename=filename)
    skills = extract_skills(sanitized_text)
    education = extract_education(sanitized_text, sections)
    work_experience, total_years = extract_experience(sanitized_text, sections)
    projects = extract_projects(sections)
    certifications = extract_certifications(sanitized_text, sections)

    missing_information: List[str] = []
    if not contact.get("email") and not contact.get("phone"):
        missing_information.append("Contact information (email/phone) not found in resume")
    if not skills:
        missing_information.append("Technical skills were not clearly listed or detected")
    if not education:
        missing_information.append("Education qualifications not mentioned in resume")
    if total_years is None and not work_experience:
        missing_information.append("Work experience duration or history not explicitly stated")
    if not projects:
        missing_information.append("Dedicated projects section not detected")

    # Factual concise summary strictly derived from extracted evidence
    summary_parts: List[str] = []
    display_name = contact.get("name") or "Candidate"
    if total_years is not None:
        summary_parts.append(f"{display_name} has {total_years:g} years of stated/inferred experience.")
    elif work_experience:
        summary_parts.append(f"{display_name} lists {len(work_experience)} work experience entries (duration unverified).")
    else:
        summary_parts.append(f"{display_name}'s work experience duration is not explicitly stated in the resume.")

    if skills:
        summary_parts.append(f"Detected technical skills include {', '.join(skills[:8])}{'...' if len(skills) > 8 else ''}.")
    if education:
        summary_parts.append(f"Education mentions {education[0]['degree']}.")
    if projects:
        summary_parts.append(f"Lists {len(projects)} project(s).")
    if "Tamil" in languages:
        summary_parts.append("Resume includes Tamil text content.")

    return {
        "contact": contact,
        "languages": languages,
        "technical_skills": skills,
        "education": education,
        "work_experience": work_experience,
        "total_experience_years": total_years,
        "projects": projects,
        "certifications": certifications,
        "missing_information": missing_information,
        "summary": " ".join(summary_parts),
        "sanitized_text": sanitized_text,
    }
