"""Tests for CLI-level data structures and basic import behavior."""

import importlib

from src.cli import MockInterviewSession


def test_mock_interview_session_defaults() -> None:
    session = MockInterviewSession()

    assert session.questions == []
    assert session.answers == []
    assert session.help_enabled is False
    assert session.completed is False
    assert session.role is None
    assert session.company is None


def test_cli_module_imports_cleanly() -> None:
    # Smoke test to ensure importing the CLI module does not raise.
    importlib.import_module("src.cli")


