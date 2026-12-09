"""Excel (.xlsx) and PDF (.pdf) report generation for HireRank AI."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any, Dict, List


def generate_excel_report(job: Dict[str, Any], rankings: List[Dict[str, Any]]) -> bytes:
    """Create a formatted Excel workbook using xlsxwriter."""
    import xlsxwriter  # type: ignore

    output = io.BytesIO()
    workbook = xlsxwriter.Workbook(output, {"in_memory": True})
    ws = workbook.add_worksheet("Candidate Rankings")

    header_fmt = workbook.add_format(
        {"bold": True, "bg_color": "#0F172A", "font_color": "#FFFFFF", "border": 1, "valign": "vcenter"}
    )
    title_fmt = workbook.add_format({"bold": True, "font_size": 14, "font_color": "#0F172A"})
    sub_fmt = workbook.add_format({"font_size": 10, "font_color": "#475569"})
    cell_fmt = workbook.add_format({"border": 1, "valign": "top", "text_wrap": True})
    num_fmt = workbook.add_format({"border": 1, "valign": "top", "num_format": "0.00"})

    ws.write(0, 0, f"HireRank AI — Candidate Screening Report: {job.get('title', 'Job')}", title_fmt)
    ws.write(1, 0, f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | Total Candidates: {len(rankings)}", sub_fmt)

    headers = [
        "Rank",
        "AI Rank",
        "Candidate Name",
        "Email",
        "Match Score (%)",
        "Skills Score",
        "Experience Score",
        "Project Score",
        "Education Score",
        "JD Relevance",
        "Experience (Yrs)",
        "Education",
        "Matched Skills",
        "Skill Gaps (Missing Required)",
        "Unverified / Missing Info",
        "HR Status",
        "AI Explanation",
    ]
    for col, h in enumerate(headers):
        ws.write(3, col, h, header_fmt)
        ws.set_column(col, col, 22 if col >= 12 else 16)

    for row_idx, r in enumerate(rankings, start=4):
        bd = r.get("score_breakdown", {})
        ws.write_number(row_idx, 0, int(r.get("rank", row_idx - 3)), cell_fmt)
        ws.write_number(row_idx, 1, int(r.get("ai_rank", row_idx - 3)), cell_fmt)
        ws.write(row_idx, 2, r.get("candidate_name") or "", cell_fmt)
        ws.write(row_idx, 3, r.get("candidate_email") or "Not mentioned", cell_fmt)
        ws.write_number(row_idx, 4, float(r.get("match_score", 0)), num_fmt)
        ws.write_number(row_idx, 5, float(bd.get("technical_skills", 0)), num_fmt)
        ws.write_number(row_idx, 6, float(bd.get("relevant_experience", 0)), num_fmt)
        ws.write_number(row_idx, 7, float(bd.get("project_experience", 0)), num_fmt)
        ws.write_number(row_idx, 8, float(bd.get("education_requirements", 0)), num_fmt)
        ws.write_number(row_idx, 9, float(bd.get("job_description_relevance", 0)), num_fmt)
        exp_val = r.get("total_experience_years")
        ws.write(row_idx, 10, str(exp_val) if exp_val is not None else "Unverified", cell_fmt)
        ws.write(row_idx, 11, r.get("education_summary") or "Not mentioned", cell_fmt)
        ws.write(row_idx, 12, ", ".join(r.get("matched_skills", [])), cell_fmt)
        ws.write(row_idx, 13, ", ".join(r.get("missing_required_skills", [])), cell_fmt)
        ws.write(row_idx, 14, "; ".join(r.get("missing_information", [])), cell_fmt)
        ws.write(row_idx, 15, r.get("hr_status", "pending_review"), cell_fmt)
        ws.write(row_idx, 16, r.get("explanation") or "", cell_fmt)

    workbook.close()
    return output.getvalue()


def _escape_pdf_text(text: str) -> str:
    ascii_safe = text.encode("latin-1", "replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_minimal_pdf(lines: List[str]) -> bytes:
    """Pure-Python valid PDF 1.4 generator fallback when reportlab is not installed."""
    pages_lines: List[List[str]] = [lines[i : i + 45] for i in range(0, max(1, len(lines)), 45)]
    objects: List[bytes] = []

    # 1: Catalog, 2: Pages, 3: Font
    page_ids = [4 + idx * 2 for idx in range(len(pages_lines))]
    kids_ref = " ".join(f"{pid} 0 R" for pid in page_ids)

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(page_ids)} >>\nendobj\n".encode("latin-1"))
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    for idx, p_lines in enumerate(pages_lines):
        page_obj_id = 4 + idx * 2
        content_obj_id = page_obj_id + 1
        stream_cmds = ["BT", "/F1 10 Tf", "45 760 Td", "15 TL"]
        for line_idx, line in enumerate(p_lines):
            escaped = _escape_pdf_text(line[:110])
            if line_idx == 0:
                stream_cmds.append(f"({escaped}) Tj")
            else:
                stream_cmds.append(f"T* ({escaped}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")

        objects.append(
            f"{page_obj_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_obj_id} 0 R >>\nendobj\n".encode("latin-1")
        )
        objects.append(
            f"{content_obj_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: List[int] = [0]
    for obj in objects:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(offsets)}\n".encode("latin-1"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.write(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return buf.getvalue()


def generate_pdf_report(job: Dict[str, Any], rankings: List[Dict[str, Any]]) -> bytes:
    """Create a structured PDF report using reportlab first, falling back to pure-Python PDF."""
    try:
        from reportlab.lib import colors  # type: ignore
        from reportlab.lib.pagesizes import letter  # type: ignore
        from reportlab.lib.styles import getSampleStyleSheet  # type: ignore
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle  # type: ignore

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=36, rightMargin=36, topMargin=36, bottomMargin=36)
        styles = getSampleStyleSheet()
        story = [
            Paragraph(f"HireRank AI — Candidate Screening Report: {job.get('title', 'Job')}", styles["Title"]),
            Paragraph(
                f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
                f"Total Ranked Candidates: {len(rankings)}",
                styles["Normal"],
            ),
            Spacer(1, 14),
        ]
        table_data = [["Rank", "Candidate", "Score", "Matched Skills", "Skill Gaps", "HR Status"]]
        for r in rankings[:50]:
            table_data.append(
                [
                    str(r.get("rank", "-")),
                    (r.get("candidate_name") or "")[:28],
                    f"{float(r.get('match_score', 0)):.1f}%",
                    ", ".join(r.get("matched_skills", [])[:4]) or "None",
                    ", ".join(r.get("missing_required_skills", [])[:4]) or "None",
                    str(r.get("hr_status", "pending_review")),
                ]
            )
        t = Table(table_data, colWidths=[36, 120, 48, 120, 120, 80])
        t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        story.append(t)
        doc.build(story)
        return buf.getvalue()
    except Exception:
        lines = [
            f"HireRank AI - Candidate Screening Report: {job.get('title', 'Job')}",
            f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | Total Ranked: {len(rankings)}",
            "-" * 90,
        ]
        for r in rankings:
            lines.append(
                f"#{r.get('rank', '-')} {r.get('candidate_name', 'Unknown')} | Score: {float(r.get('match_score', 0)):.1f}% | Status: {r.get('hr_status', 'pending_review')}"
            )
            lines.append(f"   Matched Skills: {', '.join(r.get('matched_skills', [])) or 'None'}")
            lines.append(f"   Skill Gaps: {', '.join(r.get('missing_required_skills', [])) or 'None'}")
            lines.append(f"   Explanation: {(r.get('explanation') or '')[:95]}")
            lines.append("")
        return _build_minimal_pdf(lines)


def generate_interview_pdf_report(session: Dict[str, Any], report: Dict[str, Any]) -> bytes:
    """Generate a downloadable PDF report for a completed AI voice interview."""
    lines = [
        f"HireRank AI - AI Voice Interview Report",
        f"Candidate: {session.get('candidate_name', 'Candidate')} ({session.get('candidate_email', 'N/A')})",
        f"Job Role: {session.get('job_title', 'Role')} | Status: {session.get('status', 'completed')}",
        f"Job Relevance Match: {session.get('job_match_score', 0)}% | Interview Overall: {report.get('overall_score', 0)}%",
        "-" * 90,
        f"Technical Answer Relevance: {report.get('technical_answer_relevance', 0)}%",
        f"Technical Knowledge:        {report.get('technical_knowledge', 0)}%",
        f"Problem Solving:            {report.get('problem_solving_explanation', 0)}%",
        f"Project Understanding:      {report.get('project_understanding', 0)}%",
        f"Communication Clarity:      {report.get('communication_clarity', 0)}%",
        "",
        "Strengths:",
    ]
    for s in report.get("strengths", []):
        lines.append(f"  + {s}")
    lines.append("Areas for Improvement:")
    for a in report.get("areas_for_improvement", []):
        lines.append(f"  - {a}")
    lines.append("Suggested Learning Topics:")
    for t in report.get("suggested_learning_topics", []):
        lines.append(f"  * {t}")
    lines.append("")
    lines.append("Interview Transcript:")
    for idx, turn in enumerate(session.get("transcript", []), start=1):
        lines.append(f"Q{idx} [{turn.get('category', 'General')}]: {turn.get('question', '')[:95]}")
        ans = "(Skipped)" if turn.get("skipped") else (turn.get("answer") or "")
        lines.append(f"A{idx}: {ans[:95]}")
        fb = turn.get("evaluation", {}).get("feedback")
        if fb:
            lines.append(f"   Assessment: {fb[:95]}")
        lines.append("")
    lines.append(report.get("hr_recommendation_note", "HR must make the final hiring decision."))
    return _build_minimal_pdf(lines)
