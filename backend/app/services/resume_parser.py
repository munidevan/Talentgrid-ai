"""Resume file parsing for PDF, DOCX, and ZIP archives."""

from __future__ import annotations

import hashlib
import io
import os
import re
import zipfile
from pathlib import Path
from typing import Dict, List, Tuple
import xml.etree.ElementTree as ET


SUPPORTED_EXTENSIONS = {".pdf", ".docx"}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compute_text_fingerprint(text: str) -> str:
    normalized = re.sub(r"\s+", " ", (text or "").strip().lower())
    return hashlib.sha256(normalized.encode("utf-8", errors="ignore")).hexdigest()


def extract_text_from_pdf(data: bytes) -> Tuple[str, str]:
    """Extract text from PDF using PyMuPDF first, falling back to PyPDF2."""
    # Try PyMuPDF (fitz)
    try:
        import fitz  # type: ignore

        doc = fitz.open(stream=data, filetype="pdf")
        pages: List[str] = []
        for page in doc:
            pages.append(page.get_text("text") or "")
        text = "\n".join(pages).strip()
        if text:
            return text, "pymupdf"
    except ImportError:
        pass
    except Exception:
        pass

    # Fallback to PyPDF2
    try:
        from PyPDF2 import PdfReader  # type: ignore

        reader = PdfReader(io.BytesIO(data))
        pages = []
        for page in reader.pages:
            pages.append(page.extract_text() or "")
        text = "\n".join(pages).strip()
        return text, "pypdf2"
    except Exception as exc:
        raise ValueError(f"Failed to parse PDF file: {exc}") from exc


def extract_text_from_docx(data: bytes) -> Tuple[str, str]:
    """Extract text from DOCX using python-docx first, falling back to XML extraction."""
    try:
        import docx  # type: ignore

        document = docx.Document(io.BytesIO(data))
        parts: List[str] = []
        for para in document.paragraphs:
            if para.text and para.text.strip():
                parts.append(para.text.strip())
        for table in document.tables:
            for row in table.rows:
                row_text = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                if row_text:
                    parts.append(" | ".join(row_text))
        text = "\n".join(parts).strip()
        if text:
            return text, "python-docx"
    except ImportError:
        pass
    except Exception:
        pass

    # Pure-Python XML fallback for .docx (ZIP of OOXML parts)
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            xml_targets = [
                name
                for name in zf.namelist()
                if name.startswith("word/") and name.endswith(".xml") and (
                    name == "word/document.xml" or "header" in name or "footer" in name
                )
            ]
            if not xml_targets:
                raise ValueError("Invalid DOCX structure: missing word/document.xml")

            paragraphs: List[str] = []
            ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            for target in xml_targets:
                raw_xml = zf.read(target)
                root = ET.fromstring(raw_xml)
                for p in root.findall(".//w:p", ns):
                    texts = [t.text for t in p.findall(".//w:t", ns) if t.text]
                    joined = "".join(texts).strip()
                    if joined:
                        paragraphs.append(joined)
            text = "\n".join(paragraphs).strip()
            return text, "docx-xml"
    except Exception as exc:
        raise ValueError(f"Failed to parse DOCX file: {exc}") from exc


def extract_resume_text(filename: str, data: bytes) -> Tuple[str, str]:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return extract_text_from_pdf(data)
    if ext == ".docx":
        return extract_text_from_docx(data)
    raise ValueError(f"Unsupported file extension '{ext}'. Only PDF and DOCX are supported.")


def unpack_zip_resumes(zip_bytes: bytes, max_files: int = 100) -> List[Dict[str, object]]:
    """Safely extract PDF and DOCX resumes from a ZIP archive."""
    extracted: List[Dict[str, object]] = []
    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                # Prevent zip-slip / hidden macOS metadata entries
                clean_name = os.path.basename(info.filename.replace("\\", "/"))
                if not clean_name or clean_name.startswith(".") or "__MACOSX" in info.filename:
                    continue
                ext = Path(clean_name).suffix.lower()
                if ext not in SUPPORTED_EXTENSIONS:
                    continue
                if len(extracted) >= max_files:
                    break
                content = zf.read(info.filename)
                extracted.append({"filename": clean_name, "data": content, "ext": ext})
    except zipfile.BadZipFile as exc:
        raise ValueError(f"Invalid ZIP archive: {exc}") from exc
    return extracted
