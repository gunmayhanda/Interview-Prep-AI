"""Tests for the evaluator module stubs."""

from src.evaluator import (
    EvaluationResult,
    evaluate_answer,
    evaluate_session,
)


def test_evaluate_answer_returns_evaluation_result() -> None:
    result = evaluate_answer(
        llm=None,
        question="Tell me about yourself.",
        answer="Sample answer",
        context=None,
    )

    assert isinstance(result, EvaluationResult)
    assert isinstance(result.clarity_score, float)
    assert isinstance(result.specificity_score, float)
    assert isinstance(result.star_score, float)
    assert isinstance(result.overall_comments, str)


def test_evaluate_session_returns_evaluation_result() -> None:
    result = evaluate_session(
        questions=["Q1"],
        answers=["A1"],
        llm=None,
        context=None,
    )

    assert isinstance(result, EvaluationResult)
    assert isinstance(result.clarity_score, float)
    assert isinstance(result.specificity_score, float)
    assert isinstance(result.star_score, float)
    assert isinstance(result.overall_comments, str)


