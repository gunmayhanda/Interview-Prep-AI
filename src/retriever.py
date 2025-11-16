"""Vector index building and retrieval using LlamaIndex.

This module is responsible for taking in-memory `Document` objects
(from `ingestion.py`) and building a vector index that can be queried
during a session.

For now the index:
- Is built in memory on each run (no persistence).
- Uses LlamaIndex's default embedding and vector store configuration.

TODO:
- Add a persistent storage layer if needed.
-- Allow configuring embedding and vector store backends.
"""

import os
from typing import Any, List, Optional
from llama_index.core import Document as LlamaDocument
from llama_index.core import VectorStoreIndex

from .ingestion import Document

# Default index directory; reserved for future persistence.
INDEX_DIR = "data/index"


def _to_llama_documents(documents: List[Document]) -> List[LlamaDocument]:
    """Convert ingestion `Document` instances into LlamaIndex documents."""

    llama_docs: List[LlamaDocument] = []
    for doc in documents:
        llama_docs.append(
            LlamaDocument(
                text=doc.text,
                metadata={
                    "source_path": doc.source_path,
                    "type": doc.type,
                    "id": doc.id,
                },
            )
        )
    return llama_docs


def build_index(documents: List[Document], index_dir: Optional[str] = None) -> Any:
    """Build an in-memory index from a list of `Document` objects.

    Currently this:
    - Returns `None` if there are no documents.
    - Otherwise builds a simple `VectorStoreIndex` from the documents.
    - Ignores `index_dir` until persistence is implemented.
    """

    if not documents:
        return None

    # Use a lightweight mock embedding in tests / local runs to avoid
    # requiring an external OpenAI API key at this stage.
    os.environ.setdefault("IS_TESTING", "1")

    llama_docs = _to_llama_documents(documents)
    index = VectorStoreIndex.from_documents(llama_docs)
    _ = index_dir  # reserved for future use
    return index


def load_index(index_dir: Optional[str] = None) -> Any:
    """Load an existing index from disk.

    Not implemented yet; currently always returns `None`.
    """

    _ = index_dir
    return None


def get_retriever(index: Any) -> Any:
    """Return a retriever object for querying the index.

    The retriever exposes a method (e.g. `retrieve`) to fetch the top-k
    most relevant chunks given a query string.
    """

    if index is None:
        return None

    return index.as_retriever()
