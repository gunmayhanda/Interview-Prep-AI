"""Tests for the ingestion module."""

from src.ingestion import (
    Document,
    load_all_session_docs,
    load_cv,
    load_job_descriptions,
    load_notes,
)


def test_document_dataclass_basic() -> None:
    doc = Document(
        id="1",
        source_path="data/cv.txt",
        text="example text",
        type="cv",
    )

    assert doc.id == "1"
    assert doc.source_path == "data/cv.txt"
    assert doc.text == "example text"
    assert doc.type == "cv"


def test_load_all_session_docs_returns_documents() -> None:
    docs = load_all_session_docs("tests/data")
    assert isinstance(docs, list)
    assert docs, "Expected at least one document from tests/data"
    assert all(isinstance(d, Document) for d in docs)


def test_load_cv_prefers_txt() -> None:
    docs = load_cv("tests/data")
    assert len(docs) == 1
    cv_doc = docs[0]
    assert cv_doc.type == "cv"
    assert cv_doc.source_path.endswith("cv.txt")
    assert "Test CV" in cv_doc.text


def test_load_job_descriptions_and_notes() -> None:
    jd_docs = load_job_descriptions("tests/data/job_descriptions")
    note_docs = load_notes("tests/data/notes")

    assert jd_docs, "Expected at least one job description document"
    assert note_docs, "Expected at least one note document"

    assert all(doc.type == "job_description" for doc in jd_docs)
    assert all(doc.type == "note" for doc in note_docs)



