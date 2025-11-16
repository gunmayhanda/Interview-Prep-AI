"""FastAPI backend for the Interview Prep AI project.

This module exposes a small HTTP API around the existing ingestion,
retriever, LLM, evaluator, and tracking logic so that a frontend can
interact with the system.
"""

import base64
import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import ingestion, retriever, chain, evaluator, tracker
from .cli import MockInterviewSession


app = FastAPI(title="Interview Prep AI")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store. This is intentionally simple and ephemeral.
SESSIONS: Dict[str, Dict[str, Any]] = {}

# Global document library. Keys are document IDs (UUIDs).
DOCUMENT_LIBRARY: Dict[str, Dict[str, Any]] = {}

# Ensure upload directory exists.
UPLOAD_DIR = Path("data/uploads")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Session persistence file.
SESSION_STORAGE_FILE = Path("data/sessions.json")
SESSION_STORAGE_FILE.parent.mkdir(parents=True, exist_ok=True)

# Encryption key derivation - use a fixed salt stored in code (not ideal for production, but okay for local tool).
# In production, this should be derived from user's master password.
_ENCRYPTION_SALT = b"interview-prep-ai-salt-v1"  # Fixed salt for key derivation.


def _get_encryption_key(session_id: str) -> bytes:
    """Derive encryption key from session_id for API key encryption."""
    # Use session_id as password input, derive key using PBKDF2.
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=_ENCRYPTION_SALT,
        iterations=100000,
    )
    key = base64.urlsafe_b64encode(kdf.derive(session_id.encode()))
    return key


def _encrypt_api_key(api_key: str, session_id: str) -> str:
    """Encrypt OpenAI API key for storage."""
    key = _get_encryption_key(session_id)
    f = Fernet(key)
    encrypted = f.encrypt(api_key.encode())
    return encrypted.decode()


def _decrypt_api_key(encrypted_key: str, session_id: str) -> str:
    """Decrypt OpenAI API key from storage."""
    key = _get_encryption_key(session_id)
    f = Fernet(key)
    decrypted = f.decrypt(encrypted_key.encode())
    return decrypted.decode()


def _scan_document_library() -> None:
    """Scan data/ directory and populate document library on startup."""
    base = Path("data")
    for path in base.rglob("*.pdf"):
        if path.is_file():
            doc_id = str(uuid.uuid4())
            DOCUMENT_LIBRARY[doc_id] = {
                "id": doc_id,
                "filename": path.name,
                "type": "cv" if "cv" in path.name.lower() else "note" if "note" in str(path) else "job_description",
                "uploaded_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(),
                "path": str(path),
            }
    for path in base.rglob("*.txt"):
        if path.is_file():
            doc_id = str(uuid.uuid4())
            DOCUMENT_LIBRARY[doc_id] = {
                "id": doc_id,
                "filename": path.name,
                "type": "cv" if "cv" in path.name.lower() else "note" if "note" in str(path) else "job_description",
                "uploaded_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(),
                "path": str(path),
            }


# Scan on startup.
_scan_document_library()


def _load_sessions_from_disk() -> None:
    """Load session metadata from disk on startup."""
    if not SESSION_STORAGE_FILE.exists():
        return

    try:
        with open(SESSION_STORAGE_FILE, "r") as f:
            data = json.load(f)
            for session_id, session_data in data.items():
                # Reconstruct session with minimal data (retriever/llm will be built on access).
                # Migrate old offline_mode to model_provider if present.
                old_offline_mode = session_data.get("offline_mode", False)
                model_provider = session_data.get("model_provider")
                if model_provider is None:
                    # Migration: convert old offline_mode to model_provider.
                    model_provider = "ollama_local" if old_offline_mode else "ollama_cloud"

                # Decrypt OpenAI API key if present.
                openai_api_key = None
                encrypted_key = session_data.get("openai_api_key_encrypted")
                if encrypted_key:
                    try:
                        openai_api_key = _decrypt_api_key(encrypted_key, session_id)
                    except Exception as e:
                        print(f"Warning: Failed to decrypt API key for session {session_id}: {e}")

                SESSIONS[session_id] = {
                    "name": session_data.get("name", f"Session {session_id[:8]}"),
                    "created_at": session_data.get("created_at"),
                    "last_accessed": session_data.get("last_accessed"),
                    "retriever": None,  # Will be rebuilt when accessed.
                    "llm": None,  # Will be rebuilt when accessed.
                    "mock_session": None,  # Will be loaded from session_data if exists.
                    "model_provider": model_provider,
                    "openai_api_key": openai_api_key,  # Plaintext in memory.
                    "azure_endpoint": session_data.get("azure_endpoint"),
                    "azure_api_version": session_data.get("azure_api_version"),
                    "azure_deployment": session_data.get("azure_deployment"),
                    "selected_document_ids": session_data.get("selected_document_ids", []),
                    "research_history": session_data.get("research_history", []),
                }
                # Restore mock_session if it exists.
                if "mock_session" in session_data and session_data["mock_session"]:
                    mock_data = session_data["mock_session"]
                    SESSIONS[session_id]["mock_session"] = MockInterviewSession(
                        help_enabled=mock_data.get("help_enabled", False),
                        role=mock_data.get("role"),
                        company=mock_data.get("company"),
                        interview_type=mock_data.get("interview_type", "behavioral"),
                        interview_spec=mock_data.get("interview_spec"),
                        questions=mock_data.get("questions", []),
                        answers=mock_data.get("answers", []),
                        completed=mock_data.get("completed", False),
                        previous_qa=mock_data.get("previous_qa", []),
                    )
                    # Restore evaluation and per-question feedback if they exist.
                    if "evaluation" in mock_data:
                        SESSIONS[session_id]["mock_evaluation"] = mock_data["evaluation"]
                    if "per_question_feedback" in mock_data:
                        SESSIONS[session_id]["mock_per_question_feedback"] = mock_data["per_question_feedback"]
                # Restore mock_interviews_history if it exists.
                if "mock_interviews_history" in session_data:
                    SESSIONS[session_id]["mock_interviews_history"] = session_data["mock_interviews_history"]
                else:
                    SESSIONS[session_id]["mock_interviews_history"] = []
    except Exception as e:
        print(f"Warning: Failed to load sessions from disk: {e}")


def _save_sessions_to_disk() -> None:
    """Save session metadata to disk (excluding retriever/llm which are in-memory only)."""
    try:
        data = {}
        for session_id, session in SESSIONS.items():
            # Only save serializable data.
            session_data = {
                "name": session.get("name", f"Session {session_id[:8]}"),
                "created_at": session.get("created_at"),
                "last_accessed": session.get("last_accessed"),
                "model_provider": session.get("model_provider", "ollama_cloud"),
                "selected_document_ids": session.get("selected_document_ids", []),
                "research_history": session.get("research_history", []),
            }
            # Encrypt and save OpenAI API key if present.
            openai_api_key = session.get("openai_api_key")
            if openai_api_key:
                try:
                    session_data["openai_api_key_encrypted"] = _encrypt_api_key(openai_api_key, session_id)
                except Exception as e:
                    print(f"Warning: Failed to encrypt API key for session {session_id}: {e}")
            # Save Azure OpenAI config if present (endpoint/deployment are not sensitive, but save them).
            if session.get("azure_endpoint"):
                session_data["azure_endpoint"] = session.get("azure_endpoint")
                session_data["azure_api_version"] = session.get("azure_api_version", "2024-12-01-preview")
                session_data["azure_deployment"] = session.get("azure_deployment")
            # Save mock_session if it exists.
            mock_session = session.get("mock_session")
            if mock_session:
                session_data["mock_session"] = {
                    "help_enabled": mock_session.help_enabled,
                    "role": mock_session.role,
                    "company": mock_session.company,
                    "interview_type": mock_session.interview_type,
                    "interview_spec": mock_session.interview_spec,
                    "questions": mock_session.questions,
                    "answers": mock_session.answers,
                    "completed": mock_session.completed,
                    "previous_qa": mock_session.previous_qa,
                    "evaluation": session.get("mock_evaluation"),
                    "per_question_feedback": session.get("mock_per_question_feedback", {}),
                }
            # Save mock_interviews_history if it exists.
            if session.get("mock_interviews_history"):
                session_data["mock_interviews_history"] = session["mock_interviews_history"]
            data[session_id] = session_data

        with open(SESSION_STORAGE_FILE, "w") as f:
            json.dump(data, f, indent=2)
    except Exception as e:
        print(f"Warning: Failed to save sessions to disk: {e}")


# Load sessions on startup.
_load_sessions_from_disk()


class SessionInitRequest(BaseModel):
    offline_mode: bool = False


class SessionInitResponse(BaseModel):
    session_id: str
    num_documents: int
    offline_mode: bool


class SessionInfo(BaseModel):
    id: str
    name: str
    created_at: str
    last_accessed: str
    num_documents: int
    research_count: int
    mock_status: str  # "none", "in_progress", "completed"


class CreateSessionRequest(BaseModel):
    name: Optional[str] = None
    model_provider: str = "ollama_cloud"


class CreateSessionResponse(BaseModel):
    session_id: str
    name: str
    num_documents: int
    model_provider: str


class RenameSessionRequest(BaseModel):
    session_id: str
    name: str


class DeleteSessionRequest(BaseModel):
    session_id: str


class ResearchRequest(BaseModel):
    session_id: str
    question: str


class ResearchResponse(BaseModel):
    answer: str
    model_provider: str


class MockStartRequest(BaseModel):
    session_id: str
    role: Optional[str] = None
    company: Optional[str] = None
    help_enabled: bool = False
    interview_type: str = "behavioral"
    interview_spec: Optional[str] = None


class MockStartResponse(BaseModel):
    question: str
    question_number: int


class MockNextRequest(BaseModel):
    session_id: str
    answer: str
    continue_interview: bool = True


class MockNextResponse(BaseModel):
    done: bool
    question: Optional[str] = None
    question_number: Optional[int] = None


class MockFinishRequest(BaseModel):
    session_id: str


class MockFinishResponse(BaseModel):
    clarity_score: float
    specificity_score: float
    star_score: float
    overall_comments: str


class EvaluateAnswerRequest(BaseModel):
    session_id: str
    question_index: int


class EvaluateAnswerResponse(BaseModel):
    clarity_score: float
    specificity_score: float
    star_score: float
    overall_comments: str


class LearnRequest(BaseModel):
    session_id: str
    days: int = 7
    spec: Optional[str] = None


class LearnResponse(BaseModel):
    plan: str


class SetModelRequest(BaseModel):
    provider: str
    openai_api_key: Optional[str] = None
    # Azure OpenAI fields
    azure_endpoint: Optional[str] = None
    azure_api_version: Optional[str] = None
    azure_deployment: Optional[str] = None


class SetModelResponse(BaseModel):
    provider: str
    status: str


class GetModelConfigResponse(BaseModel):
    provider: str
    has_openai_key: bool
    # Azure OpenAI fields
    azure_endpoint: Optional[str] = None
    azure_api_version: Optional[str] = None
    azure_deployment: Optional[str] = None


class DocumentInfo(BaseModel):
    id: str
    filename: str
    type: str
    uploaded_at: str
    path: str


class SelectDocumentsRequest(BaseModel):
    session_id: str
    document_ids: List[str]


class MockStateResponse(BaseModel):
    exists: bool
    role: Optional[str] = None
    company: Optional[str] = None
    interview_type: Optional[str] = None
    interview_spec: Optional[str] = None
    help_enabled: bool = False
    completed: bool = False
    questions: List[str] = []
    answers: List[str] = []
    current_question_number: int = 0
    evaluation_clarity_score: Optional[float] = None
    evaluation_specificity_score: Optional[float] = None
    evaluation_star_score: Optional[float] = None
    evaluation_overall_comments: Optional[str] = None
    per_question_feedback: Dict[int, Dict[str, Any]] = {}


class MockInterviewHistoryItem(BaseModel):
    id: str
    completed_at: str
    role: Optional[str] = None
    company: Optional[str] = None
    interview_type: str = "behavioral"
    interview_spec: Optional[str] = None
    help_enabled: bool = False
    questions: List[str] = []
    answers: List[str] = []
    evaluation_clarity_score: Optional[float] = None
    evaluation_specificity_score: Optional[float] = None
    evaluation_star_score: Optional[float] = None
    evaluation_overall_comments: Optional[str] = None
    per_question_feedback: Dict[int, Dict[str, Any]] = {}


@app.get("/health")
def health() -> Dict[str, str]:
    """Simple health check endpoint."""

    return {"status": "ok"}


def _ensure_session_retriever_llm(session_id: str) -> None:
    """Ensure a session has retriever and LLM built (lazy loading)."""
    session = SESSIONS.get(session_id)
    if not session:
        return

    # Build retriever if not already built.
    if session.get("retriever") is None:
        selected_doc_ids = session.get("selected_document_ids", list(DOCUMENT_LIBRARY.keys()))
        docs = []
        for doc_id in selected_doc_ids:
            if doc_id in DOCUMENT_LIBRARY:
                doc_info = DOCUMENT_LIBRARY[doc_id]
                path = Path(doc_info["path"])
                if path.exists():
                    if path.suffix.lower() == ".pdf":
                        text = ingestion._read_pdf_file(path)  # type: ignore
                    else:
                        text = ingestion._read_text_file(path)  # type: ignore
                    if text.strip():
                        doc = ingestion.Document(
                            id=doc_id,
                            source_path=str(path),
                            text=text.strip(),
                            type=doc_info["type"],
                        )
                        docs.append(doc)
        index = retriever.build_index(docs)
        r = retriever.get_retriever(index) if index else None
        session["retriever"] = r

    # Build LLM if not already built.
    if session.get("llm") is None:
        provider = session.get("model_provider", "ollama_cloud")
        openai_api_key = session.get("openai_api_key")
        azure_endpoint = session.get("azure_endpoint")
        azure_api_version = session.get("azure_api_version")
        azure_deployment = session.get("azure_deployment")
        llm = chain.get_llm(
            provider=provider,
            openai_api_key=openai_api_key,
            azure_endpoint=azure_endpoint,
            azure_api_version=azure_api_version,
            azure_deployment=azure_deployment,
        )
        session["llm"] = llm


@app.post("/session/init", response_model=SessionInitResponse)
def session_init(req: SessionInitRequest) -> SessionInitResponse:
    """Initialize a session (deprecated - use /sessions/create instead)."""
    # Migration: convert offline_mode to model_provider.
    provider = "ollama_local" if req.offline_mode else "ollama_cloud"
    result = create_session(CreateSessionRequest(model_provider=provider))
    return SessionInitResponse(
        session_id=result.session_id,
        num_documents=result.num_documents,
        offline_mode=req.offline_mode,  # Keep for backward compatibility.
    )


@app.get("/sessions", response_model=List[SessionInfo])
def list_sessions() -> List[SessionInfo]:
    """List all sessions with metadata."""

    sessions_list = []
    for session_id, session in SESSIONS.items():
        selected_ids = session.get("selected_document_ids", [])
        research_history = session.get("research_history", [])
        mock_session = session.get("mock_session")

        mock_status = "none"
        if mock_session:
            if mock_session.completed:
                mock_status = "completed"
            elif mock_session.questions:
                mock_status = "in_progress"

        sessions_list.append(
            SessionInfo(
                id=session_id,
                name=session.get("name", f"Session {session_id[:8]}"),
                created_at=session.get("created_at", datetime.now().isoformat()),
                last_accessed=session.get("last_accessed", datetime.now().isoformat()),
                num_documents=len(selected_ids),
                research_count=len([m for m in research_history if m.get("role") == "user"]),
                mock_status=mock_status,
            )
        )

    # Sort by created_at, most recent first (keeps sessions in place when accessed).
    sessions_list.sort(key=lambda s: s.created_at, reverse=True)
    return sessions_list


@app.post("/sessions/create", response_model=CreateSessionResponse)
def create_session(req: CreateSessionRequest) -> CreateSessionResponse:
    """Create a new session."""

    selected_doc_ids = list(DOCUMENT_LIBRARY.keys())  # Default: all docs in library.

    # Defer retriever/LLM building until first use (lazy loading via _ensure_session_retriever_llm).
    # This makes session creation instant instead of waiting for index building.
    
    # Use provided name or simple default based on timestamp.
    if req.name:
        session_name = req.name
    else:
        session_name = f"New Session {datetime.now().strftime('%b %d')}"

    session_id = str(uuid.uuid4())
    now = datetime.now().isoformat()
    provider = req.model_provider if req.model_provider in ["openai", "ollama_cloud", "ollama_local"] else "ollama_cloud"
    SESSIONS[session_id] = {
        "name": session_name,
        "created_at": now,
        "last_accessed": now,
        "retriever": None,  # Will be built lazily when first needed.
        "llm": None,  # Will be built lazily when first needed.
        "mock_session": None,
        "model_provider": provider,
        "openai_api_key": None,  # Will be set via set-model endpoint if needed.
        "azure_endpoint": None,
        "azure_api_version": None,
        "azure_deployment": None,
        "selected_document_ids": selected_doc_ids,
        "research_history": [],
    }

    _save_sessions_to_disk()

    return CreateSessionResponse(
        session_id=session_id,
        name=session_name,
        num_documents=len(selected_doc_ids),
        model_provider=provider,
    )


@app.get("/sessions/{session_id}")
def get_session(session_id: str) -> Dict[str, Any]:
    """Get session details (for switching)."""
    # Note: We don't call _ensure_session_retriever_llm() here because we only need metadata.
    # The retriever/LLM will be built lazily when actually needed (research, mock, learn).
    # This makes session switching instant instead of waiting for index building.

    session = _get_session(session_id)

    # Note: Not updating last_accessed here to keep sessions in place when switching.
    # last_accessed is still updated on other operations (research, mock, learn).

    selected_ids = session.get("selected_document_ids", [])
    return {
        "session_id": session_id,
        "name": session.get("name", f"Session {session_id[:8]}"),
        "num_documents": len(selected_ids),
        "model_provider": session.get("model_provider", "ollama_cloud"),
    }


@app.post("/sessions/{session_id}/rename", response_model=Dict[str, str])
def rename_session(session_id: str, req: RenameSessionRequest) -> Dict[str, str]:
    """Rename a session."""

    session = _get_session(session_id)
    session["name"] = req.name
    _save_sessions_to_disk()
    return {"status": "renamed", "name": req.name}


@app.delete("/sessions/{session_id}")
def delete_session(session_id: str) -> Dict[str, str]:
    """Delete a session."""

    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")

    del SESSIONS[session_id]
    _save_sessions_to_disk()
    return {"status": "deleted"}


def _get_session(session_id: str) -> Dict[str, Any]:
    session = SESSIONS.get(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@app.post("/research", response_model=ResearchResponse)
def research(req: ResearchRequest) -> ResearchResponse:
    """Run a research-style RAG query for a given session."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    r = session.get("retriever")
    llm = session.get("llm")
    model_provider = session.get("model_provider", "ollama_cloud")
    research_history = session.get("research_history", [])

    # Append user message to history before query.
    user_message = {"role": "user", "content": req.question}
    research_history.append(user_message)

    # Run query with conversation history.
    answer = chain.run_research_query(r, llm, req.question, conversation_history=research_history[:-1])

    # Append assistant response to history.
    assistant_message = {"role": "assistant", "content": answer}
    research_history.append(assistant_message)

    # Update session with new history and last_accessed.
    session["research_history"] = research_history
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return ResearchResponse(answer=answer, model_provider=model_provider)


@app.post("/mock/start", response_model=MockStartResponse)
def mock_start(req: MockStartRequest) -> MockStartResponse:
    """Start a mock interview session within an existing session."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    r = session.get("retriever")
    llm = session.get("llm")

    # Archive current completed interview to history if it exists.
    existing_mock = session.get("mock_session")
    if existing_mock and existing_mock.completed:
        history_item = {
            "id": str(uuid.uuid4()),
            "completed_at": datetime.now().isoformat(),
            "role": existing_mock.role,
            "company": existing_mock.company,
            "interview_type": existing_mock.interview_type,
            "interview_spec": existing_mock.interview_spec,
            "help_enabled": existing_mock.help_enabled,
            "questions": existing_mock.questions,
            "answers": existing_mock.answers,
            "evaluation_clarity_score": None,
            "evaluation_specificity_score": None,
            "evaluation_star_score": None,
            "evaluation_overall_comments": None,
            "per_question_feedback": {},
        }
        # Include evaluation if it exists.
        evaluation = session.get("mock_evaluation")
        if evaluation:
            history_item["evaluation_clarity_score"] = evaluation.get("clarity_score")
            history_item["evaluation_specificity_score"] = evaluation.get("specificity_score")
            history_item["evaluation_star_score"] = evaluation.get("star_score")
            history_item["evaluation_overall_comments"] = evaluation.get("overall_comments")
        # Include per-question feedback if it exists.
        per_question_feedback = session.get("mock_per_question_feedback", {})
        if per_question_feedback:
            history_item["per_question_feedback"] = per_question_feedback.copy()

        # Initialize history list if it doesn't exist.
        if "mock_interviews_history" not in session:
            session["mock_interviews_history"] = []
        session["mock_interviews_history"].append(history_item)

    mock_session = MockInterviewSession(
        help_enabled=req.help_enabled,
        role=req.role,
        company=req.company,
        interview_type=req.interview_type,
        interview_spec=req.interview_spec,
        previous_qa=[],
    )

    # Auto-rename session if we have role/company context and session still has default name.
    current_name = session.get("name", "")
    if (req.role or req.company) and current_name.startswith("New Session"):
        # Generate better name based on role/company.
        name_parts = []
        if req.company:
            name_parts.append(req.company)
        if req.role:
            name_parts.append(req.role)
        if name_parts:
            new_name = " ".join(name_parts) + " Interview"
            session["name"] = new_name
        else:
            # Fallback: use interview type if available.
            if req.interview_type != "behavioral":
                session["name"] = f"{req.interview_type.capitalize()} Interview"
            else:
                session["name"] = chain.generate_session_name(r, llm, session.get("selected_document_ids", []), DOCUMENT_LIBRARY)

    # Generate the first question.
    question_number = 1
    question = chain.generate_mock_question(
        retriever=r,
        llm=llm,
        role=mock_session.role or "",
        company=mock_session.company or "",
        interview_type=mock_session.interview_type,
        interview_spec=mock_session.interview_spec,
        question_number=question_number,
        previous_questions=[],
        previous_qa_pairs=None,
    )
    mock_session.questions.append(question)

    session["mock_session"] = mock_session
    # Clear evaluation and per-question feedback for new interview.
    session["mock_evaluation"] = None
    session["mock_per_question_feedback"] = {}
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return MockStartResponse(question=question, question_number=question_number)


@app.post("/mock/next", response_model=MockNextResponse)
def mock_next(req: MockNextRequest) -> MockNextResponse:
    """Submit an answer and optionally get the next mock interview question."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    mock_session = session.get("mock_session")
    if mock_session is None:
        raise HTTPException(status_code=400, detail="Mock interview not started")

    r = session.get("retriever")
    llm = session.get("llm")

    mock_session.answers.append(req.answer)

    # Store Q&A pair for context.
    last_question = mock_session.questions[-1] if mock_session.questions else ""
    mock_session.previous_qa.append({"question": last_question, "answer": req.answer})

    # Decide whether to continue.
    if not req.continue_interview:
        mock_session.completed = True
        session["last_accessed"] = datetime.now().isoformat()
        _save_sessions_to_disk()
        return MockNextResponse(done=True)

    question_number = len(mock_session.questions) + 1
    question = chain.generate_mock_question(
        retriever=r,
        llm=llm,
        role=mock_session.role or "",
        company=mock_session.company or "",
        interview_type=mock_session.interview_type,
        interview_spec=mock_session.interview_spec,
        question_number=question_number,
        previous_questions=mock_session.questions,
        previous_qa_pairs=mock_session.previous_qa if mock_session.previous_qa else None,
    )
    mock_session.questions.append(question)
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return MockNextResponse(done=False, question=question, question_number=question_number)


@app.post("/mock/finish", response_model=MockFinishResponse)
def mock_finish(req: MockFinishRequest) -> MockFinishResponse:
    """Finish a mock interview and return evaluation."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    mock_session = session.get("mock_session")
    if mock_session is None or not mock_session.questions:
        raise HTTPException(status_code=400, detail="No mock interview data to evaluate")

    llm = session.get("llm")
    retriever = session.get("retriever")

    # Evaluate the whole session.
    try:
        eval_result = evaluator.evaluate_session(
            questions=mock_session.questions,
            answers=mock_session.answers,
            llm=llm,
            retriever=retriever,
            role=mock_session.role,
            company=mock_session.company,
        )
    except Exception as e:
        # Return a default evaluation result if evaluation fails.
        eval_result = evaluator.EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments=f"Evaluation failed: {str(e)}. You can still get per-question feedback below.",
        )

    # Store evaluation in session for persistence.
    session["mock_evaluation"] = {
        "clarity_score": eval_result.clarity_score,
        "specificity_score": eval_result.specificity_score,
        "star_score": eval_result.star_score,
        "overall_comments": eval_result.overall_comments,
    }

    # Log to MLflow; this assumes global configuration via tracker.
    try:
        metadata = {"role": mock_session.role, "company": mock_session.company}
        tracker.log_mock_session(mock_session, eval_result, metadata)
    except Exception:
        # Don't fail if MLflow logging fails.
        pass

    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return MockFinishResponse(
        clarity_score=eval_result.clarity_score,
        specificity_score=eval_result.specificity_score,
        star_score=eval_result.star_score,
        overall_comments=eval_result.overall_comments,
    )


@app.post("/learn", response_model=LearnResponse)
def learn(req: LearnRequest) -> LearnResponse:
    """Generate a personalized learning plan using RAG and LLM."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    retriever = session.get("retriever")
    llm = session.get("llm")

    # Get optional role/company from mock_session if available (for context, not required).
    mock_session = session.get("mock_session")
    role = None
    company = None
    if mock_session:
        role = mock_session.role
        company = mock_session.company

    # Generate learning plan using RAG.
    plan = chain.generate_learning_plan(
        retriever=retriever,
        llm=llm,
        days=req.days,
        spec=req.spec,
        role=role,
        company=company,
    )

    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return LearnResponse(plan=plan)


@app.post("/session/{session_id}/set-model", response_model=SetModelResponse)
def set_model(session_id: str, req: SetModelRequest) -> SetModelResponse:
    """Set model provider for a session (recreates LLM with new provider)."""

    session = _get_session(session_id)

    # Validate provider.
    if req.provider not in ["openai", "azure_openai", "ollama_cloud", "ollama_local"]:
        raise HTTPException(status_code=400, detail=f"Invalid provider: {req.provider}")

    # Handle OpenAI provider (standard OpenAI).
    openai_api_key = None
    azure_endpoint = None
    azure_api_version = None
    azure_deployment = None
    
    if req.provider == "openai":
        if not req.openai_api_key:
            # Check if we already have a key stored.
            openai_api_key = session.get("openai_api_key")
            if not openai_api_key:
                raise HTTPException(status_code=400, detail="OpenAI API key is required for OpenAI provider")
        else:
            # Strip whitespace from API key.
            openai_api_key = req.openai_api_key.strip()
            
            # Basic format check (should start with sk- or sk-proj-).
            if not (openai_api_key.startswith("sk-") or openai_api_key.startswith("sk-proj-")):
                raise HTTPException(
                    status_code=400,
                    detail="Invalid OpenAI API key format. Key should start with 'sk-' or 'sk-proj-'."
                )
            
            # Validate key by trying to create LLM client.
            try:
                from langchain_openai import ChatOpenAI
                from langchain_core.messages import HumanMessage
                test_llm = ChatOpenAI(model="gpt-4o-mini", api_key=openai_api_key, temperature=0.7)
                # Try a simple test invocation to validate.
                test_llm.invoke([HumanMessage(content="test")])
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid OpenAI API key: {str(e)}")
    
    # Handle Azure OpenAI provider.
    elif req.provider == "azure_openai":
        # Check if we have stored Azure config.
        if not req.azure_endpoint or not req.azure_deployment or not req.openai_api_key:
            stored_endpoint = session.get("azure_endpoint")
            stored_deployment = session.get("azure_deployment")
            stored_key = session.get("openai_api_key")
            
            if stored_endpoint and stored_deployment and stored_key:
                azure_endpoint = stored_endpoint
                azure_deployment = stored_deployment
                azure_api_version = session.get("azure_api_version", "2024-12-01-preview")
                openai_api_key = stored_key
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Azure OpenAI requires: endpoint, deployment name, and API key"
                )
        else:
            # Strip whitespace from all fields.
            azure_endpoint = req.azure_endpoint.strip().rstrip("/")
            azure_deployment = req.azure_deployment.strip()
            azure_api_version = (req.azure_api_version or "2024-12-01-preview").strip()
            openai_api_key = req.openai_api_key.strip()
            
            # Basic validation.
            if not azure_endpoint.startswith("https://"):
                raise HTTPException(status_code=400, detail="Azure endpoint must start with 'https://'")
            
            # Validate by trying to create LLM client.
            try:
                from langchain_openai import AzureChatOpenAI
                from langchain_core.messages import HumanMessage
                test_llm = AzureChatOpenAI(
                    azure_endpoint=azure_endpoint,
                    azure_deployment=azure_deployment,
                    api_version=azure_api_version,
                    api_key=openai_api_key,
                    temperature=0.7,
                )
                # Try a simple test invocation to validate.
                test_llm.invoke([HumanMessage(content="test")])
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Invalid Azure OpenAI configuration: {str(e)}")
    
    else:
        # Clear OpenAI/Azure config if switching away.
        openai_api_key = None
        azure_endpoint = None
        azure_api_version = None
        azure_deployment = None

    # Update session.
    session["model_provider"] = req.provider
    session["openai_api_key"] = openai_api_key
    session["azure_endpoint"] = azure_endpoint
    session["azure_api_version"] = azure_api_version
    session["azure_deployment"] = azure_deployment
    session["llm"] = None  # Force recreation of LLM on next use.
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return SetModelResponse(provider=req.provider, status="updated")


@app.get("/session/{session_id}/model-config", response_model=GetModelConfigResponse)
def get_model_config(session_id: str) -> GetModelConfigResponse:
    """Get current model configuration for a session."""

    session = _get_session(session_id)
    provider = session.get("model_provider", "ollama_cloud")
    has_openai_key = bool(session.get("openai_api_key"))

    return GetModelConfigResponse(
        provider=provider,
        has_openai_key=has_openai_key,
        azure_endpoint=session.get("azure_endpoint"),
        azure_api_version=session.get("azure_api_version"),
        azure_deployment=session.get("azure_deployment"),
    )


@app.get("/documents", response_model=List[DocumentInfo])
def get_documents() -> List[DocumentInfo]:
    """Get list of all documents in the global library."""

    return [DocumentInfo(**doc) for doc in DOCUMENT_LIBRARY.values()]


@app.post("/documents/upload")
async def upload_document(file: UploadFile = File(...)) -> DocumentInfo:
    """Upload a document and add it to the global library."""

    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided")

    ext = Path(file.filename).suffix.lower()
    if ext not in [".pdf", ".txt"]:
        raise HTTPException(status_code=400, detail="Only .pdf and .txt files are supported")

    doc_id = str(uuid.uuid4())
    safe_filename = f"{doc_id}{ext}"
    file_path = UPLOAD_DIR / safe_filename

    # Save file.
    content = await file.read()
    with open(file_path, "wb") as f:
        f.write(content)

    # Determine document type based on filename/path.
    filename_lower = file.filename.lower()
    if "cv" in filename_lower or "resume" in filename_lower:
        doc_type = "cv"
    elif "job" in filename_lower or "jd" in filename_lower:
        doc_type = "job_description"
    else:
        doc_type = "note"

    doc_info = {
        "id": doc_id,
        "filename": file.filename,
        "type": doc_type,
        "uploaded_at": datetime.now().isoformat(),
        "path": str(file_path),
    }
    DOCUMENT_LIBRARY[doc_id] = doc_info

    return DocumentInfo(**doc_info)


@app.post("/session/select-documents")
def select_documents(req: SelectDocumentsRequest) -> Dict[str, Any]:
    """Select which documents to use for a session (rebuilds index)."""

    session = _get_session(req.session_id)

    # Validate that all requested document IDs exist.
    for doc_id in req.document_ids:
        if doc_id not in DOCUMENT_LIBRARY:
            raise HTTPException(status_code=404, detail=f"Document {doc_id} not found")

    # Load documents by their paths.
    docs = []
    for doc_id in req.document_ids:
        doc_info = DOCUMENT_LIBRARY[doc_id]
        path = Path(doc_info["path"])
        if path.exists():
            # Simple loading: read the file and create a Document.
            if path.suffix.lower() == ".pdf":
                text = ingestion._read_pdf_file(path)  # type: ignore
            else:
                text = ingestion._read_text_file(path)  # type: ignore
            if text.strip():
                doc = ingestion.Document(
                    id=doc_id,
                    source_path=str(path),
                    text=text.strip(),
                    type=doc_info["type"],
                )
                docs.append(doc)

    # Rebuild index with selected documents.
    index = retriever.build_index(docs)
    r = retriever.get_retriever(index) if index else None

    session["retriever"] = r
    session["selected_document_ids"] = req.document_ids
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return {"num_documents": len(docs), "selected_ids": req.document_ids}


@app.get("/session/info/{session_id}")
def get_session_info(session_id: str) -> Dict[str, Any]:
    """Get session information including document count."""

    session = _get_session(session_id)
    selected_ids = session.get("selected_document_ids", list(DOCUMENT_LIBRARY.keys()) if DOCUMENT_LIBRARY else [])
    
    # Filter out any document IDs that no longer exist in the library
    valid_selected_ids = [doc_id for doc_id in selected_ids if doc_id in DOCUMENT_LIBRARY]
    
    # Update session if we filtered out invalid IDs
    if len(valid_selected_ids) != len(selected_ids):
        session["selected_document_ids"] = valid_selected_ids if valid_selected_ids else list(DOCUMENT_LIBRARY.keys()) if DOCUMENT_LIBRARY else []
        _save_sessions_to_disk()
    
    return {
        "session_id": session_id,
        "num_documents": len(valid_selected_ids),
        "selected_document_ids": valid_selected_ids,
        "model_provider": session.get("model_provider", "ollama_cloud"),
    }


@app.get("/research/history/{session_id}")
def get_research_history(session_id: str) -> Dict[str, Any]:
    """Get conversation history for a research session."""

    session = _get_session(session_id)
    research_history = session.get("research_history", [])
    return {"history": research_history}


@app.post("/research/clear")
def clear_research_history(req: ResearchRequest) -> Dict[str, str]:
    """Clear conversation history for a research session."""

    session = _get_session(req.session_id)
    session["research_history"] = []
    return {"status": "cleared"}


@app.get("/mock/state/{session_id}", response_model=MockStateResponse)
def get_mock_state(session_id: str) -> MockStateResponse:
    """Get the current mock interview state for a session."""

    session = _get_session(session_id)
    mock_session = session.get("mock_session")

    if mock_session is None:
        return MockStateResponse(exists=False)

    evaluation = session.get("mock_evaluation")
    per_question_feedback = session.get("mock_per_question_feedback", {})

    return MockStateResponse(
        exists=True,
        role=mock_session.role,
        company=mock_session.company,
        interview_type=mock_session.interview_type,
        interview_spec=mock_session.interview_spec,
        help_enabled=mock_session.help_enabled,
        completed=mock_session.completed,
        questions=mock_session.questions,
        answers=mock_session.answers,
        current_question_number=len(mock_session.questions),
        evaluation_clarity_score=evaluation.get("clarity_score") if evaluation else None,
        evaluation_specificity_score=evaluation.get("specificity_score") if evaluation else None,
        evaluation_star_score=evaluation.get("star_score") if evaluation else None,
        evaluation_overall_comments=evaluation.get("overall_comments") if evaluation else None,
        per_question_feedback=per_question_feedback,
    )


@app.post("/mock/evaluate-answer", response_model=EvaluateAnswerResponse)
def evaluate_answer(req: EvaluateAnswerRequest) -> EvaluateAnswerResponse:
    """Evaluate a specific question-answer pair from a mock interview."""

    _ensure_session_retriever_llm(req.session_id)
    session = _get_session(req.session_id)
    mock_session = session.get("mock_session")
    if mock_session is None:
        raise HTTPException(status_code=400, detail="Mock interview not found")

    if req.question_index < 0 or req.question_index >= len(mock_session.questions):
        raise HTTPException(
            status_code=400,
            detail=f"Question index {req.question_index} out of range (0-{len(mock_session.questions)-1})",
        )

    if req.question_index >= len(mock_session.answers):
        raise HTTPException(
            status_code=400,
            detail=f"Answer not found for question {req.question_index}",
        )

    question = mock_session.questions[req.question_index]
    answer = mock_session.answers[req.question_index]

    llm = session.get("llm")
    retriever = session.get("retriever")

    # Evaluate this specific Q&A pair.
    eval_result = evaluator.evaluate_answer(
        llm=llm,
        question=question,
        answer=answer,
        retriever=retriever,
        role=mock_session.role,
        company=mock_session.company,
    )

    # Store per-question feedback for persistence.
    if "mock_per_question_feedback" not in session:
        session["mock_per_question_feedback"] = {}
    session["mock_per_question_feedback"][req.question_index] = {
        "clarity_score": eval_result.clarity_score,
        "specificity_score": eval_result.specificity_score,
        "star_score": eval_result.star_score,
        "overall_comments": eval_result.overall_comments,
    }
    session["last_accessed"] = datetime.now().isoformat()
    _save_sessions_to_disk()

    return EvaluateAnswerResponse(
        clarity_score=eval_result.clarity_score,
        specificity_score=eval_result.specificity_score,
        star_score=eval_result.star_score,
        overall_comments=eval_result.overall_comments,
    )


@app.get("/mock/history/{session_id}", response_model=List[MockInterviewHistoryItem])
def get_mock_history(session_id: str) -> List[MockInterviewHistoryItem]:
    """Get history of all completed mock interviews for a session."""

    session = _get_session(session_id)
    history = session.get("mock_interviews_history", [])

    # Sort by completed_at, most recent first.
    history_sorted = sorted(history, key=lambda x: x.get("completed_at", ""), reverse=True)

    return [
        MockInterviewHistoryItem(
            id=item["id"],
            completed_at=item["completed_at"],
            role=item.get("role"),
            company=item.get("company"),
            interview_type=item.get("interview_type", "behavioral"),
            interview_spec=item.get("interview_spec"),
            help_enabled=item.get("help_enabled", False),
            questions=item.get("questions", []),
            answers=item.get("answers", []),
            evaluation_clarity_score=item.get("evaluation_clarity_score"),
            evaluation_specificity_score=item.get("evaluation_specificity_score"),
            evaluation_star_score=item.get("evaluation_star_score"),
            evaluation_overall_comments=item.get("evaluation_overall_comments"),
            per_question_feedback=item.get("per_question_feedback", {}),
        )
        for item in history_sorted
    ]


@app.get("/mock/history/{session_id}/{interview_id}", response_model=MockInterviewHistoryItem)
def get_mock_history_item(session_id: str, interview_id: str) -> MockInterviewHistoryItem:
    """Get a specific past mock interview from history."""

    session = _get_session(session_id)
    history = session.get("mock_interviews_history", [])

    # Find the interview by ID.
    for item in history:
        if item.get("id") == interview_id:
            return MockInterviewHistoryItem(
                id=item["id"],
                completed_at=item["completed_at"],
                role=item.get("role"),
                company=item.get("company"),
                interview_type=item.get("interview_type", "behavioral"),
                interview_spec=item.get("interview_spec"),
                help_enabled=item.get("help_enabled", False),
                questions=item.get("questions", []),
                answers=item.get("answers", []),
                evaluation_clarity_score=item.get("evaluation_clarity_score"),
                evaluation_specificity_score=item.get("evaluation_specificity_score"),
                evaluation_star_score=item.get("evaluation_star_score"),
                evaluation_overall_comments=item.get("evaluation_overall_comments"),
                per_question_feedback=item.get("per_question_feedback", {}),
            )

    raise HTTPException(status_code=404, detail=f"Interview {interview_id} not found in history")


