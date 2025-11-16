"""RAG chains for question generation and answer feedback.

This module wires together:
- An LLM accessed via the local Ollama daemon (cloud or local models).
- A retriever built on top of the LlamaIndex index.

It defines high-level helpers for:
- Generating interview questions from retrieved context (mock mode).
- Producing feedback on a user's answer using retrieved context.
- Answering research-style questions over the session documents.

TODO:
- Implement actual LangChain Runnable/Chain objects.
- Tune prompts for different interview types.
- Improve error handling when the LLM or retriever is unavailable.
"""

import os
from datetime import datetime
from typing import Any, Dict, List, Optional

from langchain_community.llms import Ollama
from langchain_openai import ChatOpenAI

# Default model configuration; can be overridden via environment.
OLLAMA_CLOUD_MODEL = "qwen3-coder:480b-cloud"
OLLAMA_LOCAL_MODEL = "llama3.1:8b"
OLLAMA_BASE_URL = "http://127.0.0.1:11434"
OPENAI_DEFAULT_MODEL = "gpt-4o-mini"
DEFAULT_TEMPERATURE = 0.2
DEFAULT_MAX_TOKENS = 1024


class DummyLLM:
    """Fallback LLM used when Ollama is not available.

    It implements the same basic interface as the real client so the rest
    of the code can remain simple.
    """

    def generate(self, prompt: str) -> str:
        return (
            "LLM not available. Make sure Ollama is installed, running, and "
            "configured, or adjust OFFLINE_MODE / model settings."
        )

    def invoke(self, prompt: str) -> str:
        return self.generate(prompt)


def get_llm(
    provider: str,
    openai_api_key: Optional[str] = None,
    azure_endpoint: Optional[str] = None,
    azure_api_version: Optional[str] = None,
    azure_deployment: Optional[str] = None,
) -> Any:
    """Return an LLM client object based on provider.

    Args:
        provider: One of "openai", "azure_openai", "ollama_cloud", or "ollama_local".
        openai_api_key: Optional OpenAI API key (required if provider is "openai" or "azure_openai").
        azure_endpoint: Optional Azure OpenAI endpoint (required if provider is "azure_openai").
        azure_api_version: Optional Azure API version (defaults to "2024-12-01-preview").
        azure_deployment: Optional Azure deployment name (required if provider is "azure_openai").

    Returns:
        LLM client object or DummyLLM if all fallbacks fail.
    """

    cloud_model = os.getenv("OLLAMA_MODEL_NAME", OLLAMA_CLOUD_MODEL)
    local_model = os.getenv("OLLAMA_FALLBACK_MODEL", OLLAMA_LOCAL_MODEL)
    base_url = os.getenv("OLLAMA_BASE_URL", OLLAMA_BASE_URL)
    openai_model = os.getenv("OPENAI_MODEL_NAME", OPENAI_DEFAULT_MODEL)

    def _make_ollama_llm(model_name: str) -> Any:
        try:
            llm = Ollama(model=model_name, base_url=base_url)
            return llm
        except Exception as e:
            # Re-raise with context about what went wrong.
            raise Exception(f"Failed to create Ollama LLM with model '{model_name}' at {base_url}. Make sure Ollama is running ('ollama serve') and the model is available ('ollama pull {model_name}'). Error: {str(e)}")

    def _make_openai_llm(api_key: str) -> Any:
        # ChatOpenAI returns messages, not strings, so we need to wrap it.
        llm = ChatOpenAI(model=openai_model, api_key=api_key, temperature=0.7)
        # Wrap to match Ollama interface (return string from invoke).
        class OpenAIWrapper:
            def __init__(self, llm):
                self.llm = llm
            def invoke(self, prompt: str) -> str:
                from langchain_core.messages import HumanMessage
                response = self.llm.invoke([HumanMessage(content=prompt)])
                return response.content if hasattr(response, "content") else str(response)
            def generate(self, prompt: str) -> str:
                return self.invoke(prompt)
        return OpenAIWrapper(llm)

    def _make_azure_openai_llm(
        endpoint: str, deployment: str, api_key: str, api_version: str = "2024-12-01-preview"
    ) -> Any:
        # AzureChatOpenAI returns messages, not strings, so we need to wrap it.
        from langchain_openai import AzureChatOpenAI
        llm = AzureChatOpenAI(
            azure_endpoint=endpoint,
            azure_deployment=deployment,
            api_version=api_version,
            api_key=api_key,
            temperature=0.7,
        )
        # Wrap to match Ollama interface (return string from invoke).
        class AzureOpenAIWrapper:
            def __init__(self, llm):
                self.llm = llm
            def invoke(self, prompt: str) -> str:
                from langchain_core.messages import HumanMessage
                response = self.llm.invoke([HumanMessage(content=prompt)])
                return response.content if hasattr(response, "content") else str(response)
            def generate(self, prompt: str) -> str:
                return self.invoke(prompt)
        return AzureOpenAIWrapper(llm)

    # OpenAI provider: use OpenAI with provided key.
    if provider == "openai":
        if not openai_api_key:
            return DummyLLM()
        try:
            return _make_openai_llm(openai_api_key)
        except Exception:
            # Fallback to Ollama if OpenAI fails.
            try:
                return _make_ollama_llm(cloud_model)
            except Exception:
                try:
                    return _make_ollama_llm(local_model)
                except Exception:
                    return DummyLLM()

    # Azure OpenAI provider: use Azure OpenAI with provided config.
    if provider == "azure_openai":
        if not openai_api_key or not azure_endpoint or not azure_deployment:
            return DummyLLM()
        try:
            api_ver = azure_api_version or "2024-12-01-preview"
            return _make_azure_openai_llm(azure_endpoint, azure_deployment, openai_api_key, api_ver)
        except Exception:
            # Fallback to Ollama if Azure OpenAI fails.
            try:
                return _make_ollama_llm(cloud_model)
            except Exception:
                try:
                    return _make_ollama_llm(local_model)
                except Exception:
                    return DummyLLM()

    # Ollama Cloud provider.
    if provider == "ollama_cloud":
        try:
            return _make_ollama_llm(cloud_model)
        except Exception as e:
            # Log the error for debugging, then fallback to local.
            print(f"[WARN] Ollama cloud model '{cloud_model}' failed: {str(e)}")
            try:
                print(f"[INFO] Falling back to local model '{local_model}'...")
                return _make_ollama_llm(local_model)
            except Exception as e2:
                print(f"[ERROR] Both Ollama cloud and local models failed. Cloud error: {str(e)}, Local error: {str(e2)}")
                return DummyLLM()

    # Ollama Local provider.
    if provider == "ollama_local":
        try:
            return _make_ollama_llm(local_model)
        except Exception as e:
            print(f"[ERROR] Ollama local model '{local_model}' failed: {str(e)}")
            return DummyLLM()

    # Unknown provider, return DummyLLM.
    return DummyLLM()


def build_question_generation_chain(retriever: Any) -> Any:
    """Build a chain that generates interview questions using RAG.

    Expected behavior (stub):
    - Accept inputs such as `role` and `num_questions`.
    - Use the retriever to pull relevant context from the index.
    - Ask the LLM to propose interview questions grounded in that context.
    - Return a chain that can be called to produce a list of questions.
    """

    # TODO: implement LangChain chain composition.
    _ = retriever
    return None


def build_feedback_chain(retriever: Any) -> Any:
    """Build a chain that generates feedback for a given answer.

    Expected behavior (stub):
    - Accept inputs: `question`, `answer`, and optionally metadata.
    - Use the retriever to get context relevant to the question.
    - Construct a prompt asking the LLM to evaluate clarity,
      specificity, and STAR adherence, and suggest improvements.
    - Return a chain that outputs structured feedback.
    """

    # TODO: implement LangChain chain composition.
    _ = retriever
    return None


def generate_questions(chain: Any, num_questions: int = 5) -> List[str]:
    """Generate a list of interview questions using the given chain.

    This is a simple wrapper around the question-generation chain.
    In a future implementation, it will invoke the chain with
    appropriate inputs and parse the results into a list of strings.
    """

    # TODO: call the actual chain and parse results.
    _ = chain, num_questions
    return []


def get_feedback(chain: Any, question: str, answer: str) -> dict:
    """Get feedback on a user's answer using the feedback chain.

    Expected output (stub): a dictionary containing keys like
    `summary_feedback`, `clarity_score`, `specificity_score`,
    `star_score`, and `improved_answer`.
    """

    # TODO: call the actual chain and structure the response.
    _ = chain, question, answer
    return {}


def run_research_query(
    retriever: Any,
    llm: Any,
    question: str,
    conversation_history: Optional[List[Dict[str, str]]] = None,
) -> str:
    """Run a single research-style query over the session documents.

    This version performs a basic RAG-style lookup:
    - If the retriever or LLM is missing, returns a clear message.
    - Otherwise retrieves a few relevant chunks, builds a prompt, and
      calls the LLM to answer the question.
    - Includes conversation history if provided to maintain context.

    Args:
        retriever: The retriever object for RAG queries.
        llm: The LLM client.
        question: The current user question.
        conversation_history: Optional list of previous messages, each with
            {"role": "user" | "assistant", "content": str}.
    """

    if retriever is None:
        return "RAG is not available yet (no documents were indexed)."
    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return "LLM client is not available. Make sure Ollama is running and configured."
    # Check if it's a DummyLLM (which has methods but returns errors).
    if isinstance(llm, DummyLLM):
        return "LLM client is not available. Make sure Ollama is running and configured. Check the backend logs for details."

    try:
        nodes = retriever.retrieve(question)
    except Exception:
        return "RAG retrieval failed; check index configuration."

    texts: List[str] = []
    for node in nodes[:5]:
        text = getattr(node, "text", None)
        if not text and hasattr(node, "get_content"):
            try:
                text = node.get_content()
            except Exception:
                text = ""
        if not text:
            continue
        texts.append(str(text))

    if not texts:
        context = "(no relevant context found in your documents)"
    else:
        # Keep context reasonably small.
        context = "\n\n---\n\n".join(texts)[:4000]

    # Build conversation history section (last 10 messages to avoid token overflow).
    history_section = ""
    if conversation_history:
        recent_history = conversation_history[-10:]
        history_lines = []
        for msg in recent_history:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "user":
                history_lines.append(f"User: {content}")
            elif role == "assistant":
                history_lines.append(f"Assistant: {content}")
        if history_lines:
            history_section = (
                "Previous conversation:\n" + "\n".join(history_lines) + "\n\n"
            )

    prompt = (
        "You are an interview prep coach. Use the context below from my CV, "
        "job descriptions, and notes to answer my question.\n\n"
        f"{history_section}"
        "Context:\n"
        f"{context}\n\n"
        "Question:\n"
        f"{question}\n\n"
        "Answer clearly and concisely. Use Markdown formatting for code blocks, "
        "and for mathematical expressions use inline math with $...$ for inline formulas "
        "or $$...$$ for block/display formulas (e.g., $x^2$ or $$\\int_0^1 f(x) dx$$).\n"
    )

    if hasattr(llm, "invoke"):
        try:
            return llm.invoke(prompt)
        except Exception:
            return "LLM invocation failed while answering the research question."

    try:
        return llm.generate(prompt)
    except Exception:
        return "LLM invocation failed while answering the research question."


def generate_mock_question(
    retriever: Any,
    llm: Any,
    role: str,
    company: str,
    interview_type: str,
    question_number: int,
    previous_questions: List[str],
    interview_spec: Optional[str] = None,
    previous_qa_pairs: Optional[List[Dict[str, str]]] = None,
) -> str:
    """Generate a mock interview question using LLM + RAG.

    This function:
    - Retrieves relevant context from CV/JD using RAG
    - Builds a prompt with interview type, spec, role, company, and context
    - Uses the LLM to generate a contextual question
    - Avoids repeating previous questions
    - Can generate follow-ups based on previous Q&A pairs
    """

    role_label = role or "a candidate"
    company_label = company or "a company"

    # Build RAG context if retriever is available.
    rag_context = ""
    if retriever is not None:
        try:
            # Build retrieval query based on interview type and role.
            query_parts = []
            if role:
                query_parts.append(role)
            if interview_type == "technical":
                query_parts.append("technical skills algorithms coding")
            elif interview_type == "behavioral":
                query_parts.append("experience projects teamwork")
            else:  # mixed
                query_parts.append("skills experience")

            retrieval_query = " ".join(query_parts) if query_parts else "interview questions"
            nodes = retriever.retrieve(retrieval_query)

            texts: List[str] = []
            for node in nodes[:5]:
                text = getattr(node, "text", None)
                if not text and hasattr(node, "get_content"):
                    try:
                        text = node.get_content()
                    except Exception:
                        text = ""
                if not text:
                    continue
                texts.append(str(text))

            if texts:
                rag_context = "\n\n".join(texts)[:3000]
        except Exception:
            rag_context = ""

    # Build previous questions section.
    previous_questions_section = ""
    if previous_questions:
        prev_q_list = "\n".join([f"- {q}" for q in previous_questions[-5:]])  # Last 5 only.
        previous_questions_section = f"\n\nPrevious questions asked:\n{prev_q_list}\n"

    # Build previous Q&A pairs section for follow-up context.
    previous_qa_section = ""
    if previous_qa_pairs:
        qa_lines = []
        for qa in previous_qa_pairs[-3:]:  # Last 3 Q&A pairs.
            q = qa.get("question", "")
            a = qa.get("answer", "")
            if q and a:
                qa_lines.append(f"Q: {q}\nA: {a}")
        if qa_lines:
            previous_qa_section = f"\n\nPrevious Q&A:\n" + "\n\n".join(qa_lines) + "\n"

    # Build spec section.
    spec_section = ""
    if interview_spec:
        spec_section = f"\n\nInterview Focus/Spec:\n{interview_spec}\n"
    else:
        # Fallback instruction for classical questions.
        if interview_type == "technical":
            spec_section = (
                "\n\nGenerate classical technical interview questions (LeetCode-style "
                "algorithms, system design, coding concepts). Use the job description "
                "and candidate background to tailor the difficulty and topics.\n"
            )
        elif interview_type == "behavioral":
            spec_section = (
                "\n\nGenerate classical behavioral interview questions (Tell me about "
                "a time when... style). Use the job description to focus on relevant "
                "competencies.\n"
            )
        else:  # mixed
            spec_section = (
                "\n\nGenerate a mix of classical technical and behavioral questions. "
                "Use the job description to guide what is most relevant.\n"
            )

    # Build the full prompt.
    prompt = (
        f"You are conducting a {interview_type} interview for a {role_label} position "
        f"at {company_label}.\n"
        f"{spec_section}"
        f"{previous_questions_section}"
        f"{previous_qa_section}"
        f"\nCurrent question number: {question_number}\n"
    )

    if rag_context:
        prompt += (
            f"\nRelevant context from candidate's CV and job description:\n"
            f"{rag_context}\n"
        )

    prompt += (
        "\nGenerate the next interview question that:\n"
        "- Is appropriate for this type of interview and role\n"
        "- Relates to the role and company context\n"
        "- Hasn't been asked before (check previous questions list)\n"
        "- Builds naturally on the interview progression\n"
    )

    if previous_qa_pairs:
        prompt += (
            "- You may ask a follow-up question based on their previous answer, "
            "or proceed to a new topic. Use your discretion.\n"
        )
    else:
        prompt += "- If this is question 1, make it a strong opening question.\n"

    prompt += "\nQuestion:\n"

    # Call LLM.
    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return f"Q{question_number} for {role_label} at {company_label}: [LLM not available]"

    try:
        if hasattr(llm, "invoke"):
            response = llm.invoke(prompt)
        else:
            response = llm.generate(prompt)

        # Extract question (clean up if needed).
        question = str(response).strip()
        if not question:
            raise ValueError("Empty response from LLM")

        return question
    except Exception:
        # Fallback to placeholder if LLM fails.
        return (
            f"Q{question_number} for {role_label} at {company_label}: "
            f"[Question generation failed; please check LLM configuration]"
        )


def generate_learning_plan(
    retriever: Any,
    llm: Any,
    days: int,
    spec: Optional[str] = None,
    role: Optional[str] = None,
    company: Optional[str] = None,
) -> str:
    """Generate a personalized learning plan using RAG and LLM.

    This function:
    - Retrieves relevant context from documents using RAG
    - Builds a prompt with timeframe, spec, role/company context
    - Uses LLM to generate a structured learning plan
    - Returns plan as markdown string

    Args:
        retriever: The retriever object for RAG queries.
        llm: The LLM client.
        days: Number of days for the learning plan.
        spec: Optional learning focus/spec (e.g., "technical interview", "STAR method").
        role: Optional target role for context.
        company: Optional target company for context.
    """

    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return "LLM client is not available. Make sure Ollama is running and configured."
    # Check if it's a DummyLLM (which has methods but returns errors).
    if isinstance(llm, DummyLLM):
        return "LLM client is not available. Make sure Ollama is running and configured. Check the backend logs for details."

    # Build RAG context if retriever is available.
    rag_context = ""
    if retriever is not None:
        try:
            # Build retrieval query from spec, role, and general learning terms.
            query_parts = []
            if spec:
                query_parts.append(spec)
            if role:
                query_parts.append(role)
            if company:
                query_parts.append(company)
            query_parts.append("skills requirements qualifications experience")

            retrieval_query = " ".join(query_parts) if query_parts else "interview preparation learning"
            nodes = retriever.retrieve(retrieval_query)

            texts: List[str] = []
            for node in nodes[:8]:  # Get more context for learning plans.
                text = getattr(node, "text", None)
                if not text and hasattr(node, "get_content"):
                    try:
                        text = node.get_content()
                    except Exception:
                        text = ""
                if not text:
                    continue
                texts.append(str(text))

            if texts:
                rag_context = "\n\n---\n\n".join(texts)[:5000]  # More context for learning plans.
        except Exception:
            rag_context = ""

    # Build context sections.
    context_section = ""
    if rag_context:
        context_section = (
            f"\n\nRelevant context from your documents (CV, job descriptions, notes):\n{rag_context}\n"
        )

    role_section = ""
    if role or company:
        role_label = f"{role}" if role else "a candidate"
        company_label = f" at {company}" if company else ""
        role_section = f"\n\nTarget role: {role_label}{company_label}\n"

    spec_section = ""
    if spec:
        spec_section = f"\n\nLearning focus: {spec}\n"

    # Build prompt.
    prompt = (
        "You are an interview preparation coach. Generate a personalized learning plan.\n\n"
        f"Timeframe: {days} days\n"
        f"{spec_section}"
        f"{role_section}"
        f"{context_section}"
        "\nGenerate a structured learning plan that includes:\n"
        "- Daily or weekly breakdown based on the timeframe\n"
        "- Specific topics to study (based on the documents and learning focus)\n"
        "- Practice exercises or activities\n"
        "- Skills or knowledge gaps to address\n"
        "- Recommended resources or study materials (if applicable)\n\n"
        "Format the plan using Markdown with clear sections, headings, and bullet points. "
        "Make it actionable and specific to the timeframe and learning goals.\n\n"
        "If no documents are provided, generate a general interview preparation plan.\n\n"
        "Learning Plan:\n"
    )

    try:
        if hasattr(llm, "invoke"):
            response = llm.invoke(prompt)
        else:
            response = llm.generate(prompt)

        # Extract content from LangChain message objects.
        response_text = str(response)
        if hasattr(response, "content"):
            response_text = str(response.content)
        elif hasattr(response, "text"):
            response_text = str(response.text)

        return response_text.strip()
    except Exception as e:
        return f"Failed to generate learning plan: {str(e)}"


def generate_session_name(
    retriever: Any,
    llm: Any,
    selected_document_ids: List[str],
    doc_library: Dict[str, Any],
) -> str:
    """Generate a session name using LLM based on selected documents.

    Args:
        retriever: The retriever object (may be None).
        llm: The LLM client.
        selected_document_ids: List of document IDs selected for this session.
        doc_library: Global document library dict.

    Returns:
        A suggested session name (2-5 words).
    """

    if not selected_document_ids or not doc_library:
        # Fallback to timestamp-based name.
        return f"Session {datetime.now().strftime('%b %d')}"

    # Build context from selected documents.
    doc_context = []
    for doc_id in selected_document_ids[:5]:  # Limit to 5 docs.
        if doc_id in doc_library:
            doc_info = doc_library[doc_id]
            doc_type = doc_info.get("type", "document")
            filename = doc_info.get("filename", "")
            doc_context.append(f"{doc_type}: {filename}")

    if not doc_context:
        return f"Session {datetime.now().strftime('%b %d')}"

    context_text = "\n".join(doc_context)

    # Try to get RAG context if retriever is available.
    rag_summary = ""
    if retriever is not None:
        try:
            nodes = retriever.retrieve("role company position job title")
            texts = []
            for node in nodes[:3]:
                text = getattr(node, "text", None)
                if not text and hasattr(node, "get_content"):
                    try:
                        text = node.get_content()
                    except Exception:
                        text = ""
                if text:
                    texts.append(str(text)[:200])  # Short snippets.
            if texts:
                rag_summary = "\n".join(texts)[:500]
        except Exception:
            pass

    # Build prompt.
    prompt = (
        "Based on these documents for interview preparation, suggest a short session name (2-5 words). "
        "The name should be descriptive and help identify what this interview prep session is about.\n\n"
        f"Documents:\n{context_text}\n"
    )
    if rag_summary:
        prompt += f"\nRelevant context:\n{rag_summary[:500]}\n"

    prompt += "\nReturn only the session name, nothing else. Examples: 'Google SWE Interview', 'Amazon ML Engineer', 'System Design Prep'.\n\nSession name:"

    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return f"Session {datetime.now().strftime('%b %d')}"

    try:
        if hasattr(llm, "invoke"):
            response = llm.invoke(prompt)
        else:
            response = llm.generate(prompt)

        # Extract content from LangChain message objects.
        response_text = str(response)
        if hasattr(response, "content"):
            response_text = str(response.content)
        elif hasattr(response, "text"):
            response_text = str(response.text)

        name = response_text.strip()
        # Clean up: remove quotes, limit length.
        name = name.strip('"\'')
        if len(name) > 50:
            name = name[:47] + "..."
        if not name or len(name) < 2:
            return f"Session {datetime.now().strftime('%b %d')}"
        return name
    except Exception:
        return f"Session {datetime.now().strftime('%b %d')}"
