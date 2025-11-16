"""Document ingestion utilities for the Interview Prep AI project.

This module is responsible for loading local `.pdf` and `.txt` files
from the `data/` directory (CVs, job descriptions, notes) and turning
them into simple text documents suitable for indexing.

The implementation is intentionally simple:
- Each file becomes a single `Document`.
- Only `.txt` and `.pdf` are supported for now.

TODO:
- Implement smarter text chunking (e.g., by paragraphs or headings).
- Extend support beyond `.pdf` and `.txt` if needed.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional

from pypdf import PdfReader


@dataclass
class Document:
    """Simple in-memory representation of a text document.

    Fields are intentionally minimal for now; more metadata (e.g.,
    job title, company, tags) can be added later.
    """

    id: str
    source_path: str
    text: str
    type: str  # e.g. "cv", "job_description", "note"


def _read_text_file(path: Path) -> str:
    """Read a text file as UTF-8, ignoring decode errors."""

    return path.read_text(encoding="utf-8", errors="ignore")


def _read_pdf_file(path: Path) -> str:
    """Extract text from a PDF file using `pypdf`."""

    try:
        reader = PdfReader(str(path))
    except Exception:
        # Empty or invalid PDF; treat as no text.
        return ""

    chunks = []
    for page in reader.pages:
        text = page.extract_text() or ""
        chunks.append(text)
    return "\n".join(chunks)


def _make_document(path: Path, doc_type: str, doc_id_prefix: str) -> Optional[Document]:
    """Create a `Document` from a path, or return None if empty."""

    if path.suffix.lower() == ".txt":
        text = _read_text_file(path)
    elif path.suffix.lower() == ".pdf":
        text = _read_pdf_file(path)
    else:
        return None

    text = text.strip()
    if not text:
        return None

    return Document(
        id=f"{doc_id_prefix}:{path.name}",
        source_path=str(path),
        text=text,
        type=doc_type,
    )


def load_cv(cv_path: str) -> List[Document]:
    """Load a CV from a `.pdf` or `.txt` file.

    Resolution is:
    - Prefer a `cv.txt` file if present.
    - Otherwise use `cv.pdf` if present.
    - If neither exists, return an empty list.
    """
    base = Path(cv_path)
    txt_path = base / "cv.txt"
    pdf_path = base / "cv.pdf"

    doc: Document | None = None
    if txt_path.is_file():
        doc = _make_document(txt_path, "cv", "cv")
    elif pdf_path.is_file():
        doc = _make_document(pdf_path, "cv", "cv")

    return [doc] if doc is not None else []


def load_job_descriptions(dir_path: str) -> List[Document]:
    """Load job descriptions from a directory.

    Scans `dir_path` for `.pdf` and `.txt` files, parses each into a
    `Document`, and tags them with type "job_description".
    """
    base = Path(dir_path)
    docs: List[Document] = []
    if not base.is_dir():
        return docs

    for path in base.iterdir():
        if not path.is_file():
            continue
        if path.suffix.lower() not in {".txt", ".pdf"}:
            continue
        doc = _make_document(path, "job_description", "jd")
        if doc is not None:
            docs.append(doc)

    return docs


def load_notes(dir_path: str) -> List[Document]:
    """Load notes from a directory.

    Similar to `load_job_descriptions`, but tagged as type "note".
    """
    base = Path(dir_path)
    docs: List[Document] = []
    if not base.is_dir():
        return docs

    for path in base.iterdir():
        if not path.is_file():
            continue
        if path.suffix.lower() not in {".txt", ".pdf"}:
            continue
        doc = _make_document(path, "note", "note")
        if doc is not None:
            docs.append(doc)

    return docs


def load_all_session_docs(base_data_dir: str) -> List[Document]:
    """Load all documents for the current session from `base_data_dir`.

    This orchestrates loading:
    - CV from `<base_data_dir>/cv.pdf` or `<base_data_dir>/cv.txt`.
    - Job descriptions from `<base_data_dir>/job_descriptions/`.
    - Notes from `<base_data_dir>/notes/`.

    It returns a combined list of `Document` instances representing
    the full session corpus.
    """
    base = Path(base_data_dir)

    cv_docs = load_cv(str(base))
    jd_docs = load_job_descriptions(str(base / "job_descriptions"))
    note_docs = load_notes(str(base / "notes"))

    return [*cv_docs, *jd_docs, *note_docs]
