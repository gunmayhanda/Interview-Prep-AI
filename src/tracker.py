"""MLflow tracking utilities for Interview Prep AI.

This module centralizes configuration and logging calls to MLflow.
It assumes a local, file-based tracking URI pointing at the `mlruns/`
folder in the project root.

TODO:
- Add richer metadata (e.g., job role, company, model parameters).
- Consider grouping runs by session or date.
"""

from typing import Any, Dict, Optional

import mlflow

# Default local tracking configuration.
MLFLOW_TRACKING_URI = "mlruns"
DEFAULT_EXPERIMENT_NAME = "interview_prep_experiments"


def init_mlflow(experiment_name: Optional[str] = None) -> None:
    """Initialize MLflow tracking URI and experiment.

    This should be called once near application startup.
    """

    mlflow.set_tracking_uri(MLFLOW_TRACKING_URI)
    mlflow.set_experiment(experiment_name or DEFAULT_EXPERIMENT_NAME)


def start_run(run_name: Optional[str] = None) -> Any:
    """Start an MLflow run and return the active run object.

    Call `end_run()` when the session or interaction is finished.
    """

    return mlflow.start_run(run_name=run_name)


def log_interaction(
    question: str,
    answer: str,
    feedback: Any,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """Log a single Q&A interaction and its feedback to MLflow.

    Expected to log:
    - Raw question and answer as parameters or artifacts.
    - Feedback text and numeric scores as metrics.
    - Optional metadata such as job title or session id.
    """

    # TODO: flesh this out with real logging (params, metrics, artifacts).
    _ = question, answer, feedback, metadata


def end_run() -> None:
    """End the current MLflow run, if any."""

    mlflow.end_run()


def log_mock_session(
    session: Any,
    evaluation: Any,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    """Log a full mock interview session and its evaluation to MLflow.

    This is a minimal implementation:
    - Logs basic parameters such as mode, role, and company.
    - Logs the number of questions as a metric.
    - Logs the high-level evaluation scores as metrics.

    TODO:
    - Log the full transcript as an artifact or long text parameter.
    - Add richer metadata (session id, timestamps, etc.).
    """

    # Basic params
    mlflow.log_param("mode", "mock")
    if metadata:
        for key, value in metadata.items():
            if value is not None:
                mlflow.log_param(key, value)

    # Simple metrics
    num_questions = len(getattr(session, "questions", []))
    mlflow.log_metric("num_questions", float(num_questions))

    # EvaluationResult is expected but we keep this generic.
    clarity = getattr(evaluation, "clarity_score", None)
    specificity = getattr(evaluation, "specificity_score", None)
    star = getattr(evaluation, "star_score", None)

    if clarity is not None:
        mlflow.log_metric("clarity_score", float(clarity))
    if specificity is not None:
        mlflow.log_metric("specificity_score", float(specificity))
    if star is not None:
        mlflow.log_metric("star_score", float(star))
