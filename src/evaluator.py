"""Evaluation logic for interview answers using an LLM.

This module defines how we turn a question, an answer, and optional
context into structured evaluation metrics such as clarity,
specificity, and STAR adherence.
"""

import json
import re
from dataclasses import dataclass
from typing import Any, Dict, Optional, List


@dataclass
class EvaluationResult:
    """Structured evaluation for a single answer.

    Scores are intentionally simple for now and can be refined later.
    """

    clarity_score: float
    specificity_score: float
    star_score: float
    overall_comments: str


def _parse_evaluation_response(response_text: str) -> EvaluationResult:
    """Parse LLM response into EvaluationResult.

    Tries JSON parsing first, then regex extraction, then returns defaults.
    """
    response_text = response_text.strip()

    # Try to extract JSON from the response.
    json_match = re.search(r'\{[^{}]*"clarity_score"[^{}]*\}', response_text, re.DOTALL)
    if json_match:
        try:
            data = json.loads(json_match.group())
            return EvaluationResult(
                clarity_score=float(data.get("clarity_score", 0.0)),
                specificity_score=float(data.get("specificity_score", 0.0)),
                star_score=float(data.get("star_score", 0.0)),
                overall_comments=str(data.get("overall_comments", "")).strip(),
            )
        except (json.JSONDecodeError, ValueError, KeyError):
            pass

    # Try regex extraction as fallback.
    clarity_match = re.search(r'"clarity_score"\s*:\s*([0-9.]+)', response_text, re.IGNORECASE)
    specificity_match = re.search(r'"specificity_score"\s*:\s*([0-9.]+)', response_text, re.IGNORECASE)
    star_match = re.search(r'"star_score"\s*:\s*([0-9.]+)', response_text, re.IGNORECASE)
    comments_match = re.search(r'"overall_comments"\s*:\s*"([^"]+)"', response_text, re.IGNORECASE | re.DOTALL)

    clarity = float(clarity_match.group(1)) if clarity_match else 0.0
    specificity = float(specificity_match.group(1)) if specificity_match else 0.0
    star = float(star_match.group(1)) if star_match else 0.0
    comments = comments_match.group(1) if comments_match else "Evaluation completed, but parsing had issues."

    # Clamp scores to 0-5 range.
    clarity = max(0.0, min(5.0, clarity))
    specificity = max(0.0, min(5.0, specificity))
    star = max(0.0, min(5.0, star))

    return EvaluationResult(
        clarity_score=clarity,
        specificity_score=specificity,
        star_score=star,
        overall_comments=comments.strip() if comments else "Evaluation response could not be parsed.",
    )


def evaluate_answer(
    llm: Any,
    question: str,
    answer: str,
    retriever: Optional[Any] = None,
    role: Optional[str] = None,
    company: Optional[str] = None,
) -> EvaluationResult:
    """Evaluate a single answer using the provided LLM.

    This function:
    - Builds a prompt with scoring criteria
    - Optionally includes RAG context from retriever
    - Calls LLM and parses JSON response
    - Returns EvaluationResult with scores (0-5) and comments
    """

    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments="LLM not available for evaluation.",
        )

    # Build RAG context if retriever is available.
    rag_context = ""
    if retriever is not None:
        try:
            query_parts = []
            if role:
                query_parts.append(role)
            if company:
                query_parts.append(company)
            query_parts.append("skills experience requirements")
            retrieval_query = " ".join(query_parts)
            nodes = retriever.retrieve(retrieval_query)

            texts: List[str] = []
            for node in nodes[:3]:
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
                rag_context = "\n\n".join(texts)[:1500]
        except Exception:
            rag_context = ""

    # Build context section.
    context_section = ""
    if rag_context:
        context_section = (
            f"\n\nRelevant context from candidate's CV and job description:\n{rag_context}\n"
        )
    role_section = ""
    if role or company:
        role_label = f"{role}" if role else "a candidate"
        company_label = f" at {company}" if company else ""
        role_section = f"\n\nRole context: {role_label}{company_label}\n"

    # Build prompt.
    prompt = (
        "You are evaluating an interview answer. Provide scores and feedback.\n\n"
        "Question:\n"
        f"{question}\n\n"
        "Answer:\n"
        f"{answer}\n"
        f"{context_section}"
        f"{role_section}"
        "\nEvaluation Criteria (score each 0-5):\n"
        "- Clarity (0-5): How clear, understandable, and well-structured is the answer?\n"
        "- Specificity (0-5): Does the answer use concrete examples and details rather than vague statements?\n"
        "- STAR Adherence (0-5): For behavioral questions, how well does the answer follow Situation-Task-Action-Result structure? "
        "For technical questions, rate how well it demonstrates structured problem-solving.\n\n"
        "Return your evaluation as JSON with this exact format:\n"
        '{\n'
        '  "clarity_score": <number 0-5>,\n'
        '  "specificity_score": <number 0-5>,\n'
        '  "star_score": <number 0-5>,\n'
        '  "overall_comments": "<detailed feedback string>"\n'
        '}\n\n'
        "Provide constructive feedback that highlights strengths and areas for improvement.\n"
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
        
        return _parse_evaluation_response(response_text)
    except Exception as e:
        return EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments=f"Evaluation failed: {str(e)}",
        )


def compute_star_breakdown(answer: str) -> Dict[str, str]:
    """Stub for analyzing STAR components in an answer.

    In the future this could:
    - Try to segment the answer into Situation, Task, Action, Result.
    - Use heuristics or another model call.
    For now, it simply returns placeholders.
    """

    # TODO: implement STAR breakdown heuristics or model calls.
    _ = answer
    return {
        "situation": "",
        "task": "",
        "action": "",
        "result": "",
    }


def evaluate_session(
    questions: List[str],
    answers: List[str],
    llm: Any,
    retriever: Optional[Any] = None,
    role: Optional[str] = None,
    company: Optional[str] = None,
) -> EvaluationResult:
    """Evaluate an entire mock interview session.

    This function:
    - Takes the full transcript (questions and answers) and optional RAG context
    - Builds a comprehensive evaluation prompt
    - Asks LLM to score the session as a whole on clarity, specificity, and STAR adherence
    - Returns an `EvaluationResult` summarizing overall performance
    """

    if not questions or not answers or len(questions) != len(answers):
        return EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments="Cannot evaluate: questions and answers must be non-empty and matched.",
        )

    if llm is None or not (hasattr(llm, "invoke") or hasattr(llm, "generate")):
        return EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments="LLM not available for evaluation.",
        )

    # Build RAG context if retriever is available.
    rag_context = ""
    if retriever is not None:
        try:
            query_parts = []
            if role:
                query_parts.append(role)
            if company:
                query_parts.append(company)
            query_parts.append("skills experience requirements qualifications")
            retrieval_query = " ".join(query_parts)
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
                rag_context = "\n\n".join(texts)[:2000]
        except Exception:
            rag_context = ""

    # Build transcript section.
    transcript_lines = []
    for i, (q, a) in enumerate(zip(questions, answers), 1):
        transcript_lines.append(f"Q{i}: {q}")
        transcript_lines.append(f"A{i}: {a}")
        transcript_lines.append("")

    transcript_section = "\n".join(transcript_lines)

    # Build context sections.
    context_section = ""
    if rag_context:
        context_section = (
            f"\n\nRelevant context from candidate's CV and job description:\n{rag_context}\n"
        )
    role_section = ""
    if role or company:
        role_label = f"{role}" if role else "a candidate"
        company_label = f" at {company}" if company else ""
        role_section = f"\n\nRole context: {role_label}{company_label}\n"

    # Build prompt.
    prompt = (
        "You are evaluating a complete mock interview session. Provide overall scores and feedback.\n\n"
        "Interview Transcript:\n"
        f"{transcript_section}"
        f"{context_section}"
        f"{role_section}"
        "\nEvaluation Criteria (score each 0-5 for the overall session):\n"
        "- Clarity (0-5): How clear, understandable, and well-structured are the answers overall?\n"
        "- Specificity (0-5): Do the answers use concrete examples and details rather than vague statements?\n"
        "- STAR Adherence (0-5): How well do behavioral answers follow Situation-Task-Action-Result structure? "
        "How well do technical answers demonstrate structured problem-solving?\n\n"
        "Consider the entire session holistically. Return your evaluation as JSON with this exact format:\n"
        '{\n'
        '  "clarity_score": <number 0-5>,\n'
        '  "specificity_score": <number 0-5>,\n'
        '  "star_score": <number 0-5>,\n'
        '  "overall_comments": "<comprehensive feedback string covering strengths, weaknesses, and specific improvement areas>"\n'
        '}\n\n'
        "Provide detailed, constructive feedback that summarizes performance across all questions and offers actionable advice.\n"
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
        
        return _parse_evaluation_response(response_text)
    except Exception as e:
        return EvaluationResult(
            clarity_score=0.0,
            specificity_score=0.0,
            star_score=0.0,
            overall_comments=f"Evaluation failed: {str(e)}",
        )
