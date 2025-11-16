"""Tests for the retriever module."""

from src.ingestion import Document
from src import retriever


def test_build_index_with_empty_documents_returns_none() -> None:
    index = retriever.build_index([])
    assert index is None


def test_build_index_and_get_retriever() -> None:
    docs = [
        Document(
            id="1",
            source_path="tests/data/cv.txt",
            text="Python backend engineer with experience in interviews.",
            type="cv",
        )
    ]

    index = retriever.build_index(docs)
    assert index is not None

    r = retriever.get_retriever(index)
    assert r is not None

    # Basic smoke test: retrieval should return at least one result.
    results = r.retrieve("Python")
    assert results


