"""CLI entrypoint for the local Interview Prep AI coach.

When you run this module as `python -m src.cli`, it will:
- Initialize MLflow tracking.
- Load local documents (CV, job descriptions, notes).
- Build or load a vector index.
- Set up basic RAG-related stubs.
- Provide a simple text-based interface with three modes:
  - Mock Interview
  - Research (RAG chat)
  - Learn (study plan, based on current session only)

The current implementation is a scaffold with placeholders and TODOs.
"""

import os
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from . import ingestion, retriever, chain, evaluator, tracker


@dataclass
class MockInterviewSession:
    """In-memory representation of a single mock interview session.

    This is kept deliberately simple for now. It is not persisted across
    runs; when the CLI exits, the session data is discarded.
    """

    questions: List[str] = field(default_factory=list)
    answers: List[str] = field(default_factory=list)
    help_enabled: bool = False
    completed: bool = False
    role: Optional[str] = None
    company: Optional[str] = None
    interview_type: str = "behavioral"
    interview_spec: Optional[str] = None
    previous_qa: List[Dict[str, str]] = field(default_factory=list)


def run_mock_mode(r, llm) -> MockInterviewSession:
    """Run the mock interview mode.

    This is a scaffold that:
    - Asks for role, company, and whether help mode is enabled.
    - Asks a series of placeholder questions.
    - Stores questions and answers in a `MockInterviewSession`.
    - At the end, calls a stubbed end-of-session evaluation.

    TODO:
    - Use real question-generation chains with RAG.
    - Implement help mode (hint / rewrite) using LLM.
    - Implement end-of-session grading and logging.
    """

    print("\n[Mock Interview Mode]")
    role = input("Target role (optional): ").strip() or None
    company = input("Target company (optional): ").strip() or None

    print("\nInterview type:")
    print("  1) Behavioral")
    print("  2) Technical")
    print("  3) Mixed")
    type_choice = input("Select [1-3] (default: 1): ").strip() or "1"
    interview_type_map = {"1": "behavioral", "2": "technical", "3": "mixed"}
    interview_type = interview_type_map.get(type_choice, "behavioral")

    interview_spec = input("\nInterview spec/focus (optional, press Enter to skip): ").strip() or None

    help_ans = input("Enable help mode? [y/N]: ").strip().lower()
    help_enabled = help_ans == "y"

    session = MockInterviewSession(
        help_enabled=help_enabled,
        role=role,
        company=company,
        interview_type=interview_type,
        interview_spec=interview_spec,
        previous_qa=[],
    )

    print("\nStarting mock interview. Type 'done' when you want to stop.\n")
    question_count = 0

    while True:
        question_count += 1
        question = chain.generate_mock_question(
            retriever=r,
            llm=llm,
            role=role or "",
            company=company or "",
            interview_type=session.interview_type,
            interview_spec=session.interview_spec,
            question_number=question_count,
            previous_questions=session.questions,
            previous_qa_pairs=session.previous_qa if session.previous_qa else None,
        )
        session.questions.append(question)
        print(question)

        print("Enter your answer. Finish with an empty line (or type 'done' on its own line to end):")
        lines: List[str] = []
        while True:
            line = input()
            if line.strip().lower() == "done":
                # User chose to end the session while answering.
                break
            if not line:
                break
            lines.append(line)

        # If they typed done immediately, treat it as end-of-session without storing an empty answer.
        if not lines and (line.strip().lower() == "done"):
            # Remove the last placeholder question since it was not answered.
            session.questions.pop()
            question_count -= 1
            break

        answer = "\n".join(lines).strip()
        session.answers.append(answer)

        # Store Q&A pair for context.
        last_question = session.questions[-1] if session.questions else ""
        session.previous_qa.append({"question": last_question, "answer": answer})

        if help_enabled:
            # Simple placeholder help menu; logic will be expanded later.
            print("\n(Help mode is ON)")
            print("  [Enter] to continue to next question")
            print("  h      to request a hint (TODO)")
            print("  r      to see an improved answer example (TODO)")
            cmd = input("Choose: ").strip().lower()
            if cmd == "h":
                print("[TODO] Hint generation is not implemented yet.")
            elif cmd == "r":
                print("[TODO] Improved answer example is not implemented yet.")

        # Ask whether to continue.
        cont = input("\nAsk another question? [Y/n]: ").strip().lower()
        if cont == "n":
            break

    session.completed = True
    print("\nMock interview complete. Evaluating your session (stub)...")

    eval_result = evaluator.evaluate_session(
        questions=session.questions,
        answers=session.answers,
        llm=llm,
        retriever=r,
        role=session.role,
        company=session.company,
    )
    print(
        "TODO: show real evaluation summary. "
        "Current placeholder overall comments:",
    )
    print(f"- {eval_result.overall_comments}")

    # TODO: evaluation is still a stub; once it is real, the logged
    # values will be meaningful.
    metadata = {"role": session.role, "company": session.company}
    tracker.log_mock_session(session, eval_result, metadata)

    return session


def run_research_mode(r, llm) -> None:
    """Run the research mode (RAG chat over session documents).

    This is a scaffold. For now it simply echoes that research mode is
    not yet implemented.

    TODO:
    - Implement a RAG chain that uses the retriever and llm.
    - Answer user questions grounded in session documents.
    - Optionally log research interactions to MLflow.
    """

    print("\n[Research Mode]")
    print("Ask questions about your CV, job descriptions, or notes.")
    print("Type 'back' to return to the main menu.\n")

    while True:
        q = input("Research question: ").strip()
        if q.lower() == "back":
            break
        if not q:
            continue

        answer = chain.run_research_query(r, llm, q)
        print("\nAnswer:")
        print(answer)


def run_learn_mode(last_mock_session: Optional[MockInterviewSession], r, llm) -> None:
    """Run the learn mode (study plan generation).

    This is a scaffold. It can optionally use the last mock interview
    session from this run to tailor a plan, but nothing is persisted
    across CLI runs.

    TODO:
    - Use evaluation results and RAG context to build a real plan.
    - Allow tuning by timeframe or focus area.
    """

    print("\n[Learn Mode]")

    if last_mock_session is None or not last_mock_session.completed:
        print("No completed mock interview session found.")
        print("A future implementation will still build a plan from your docs.\n")
    else:
        print("Using your last mock interview session to inform the plan.\n")

    # TODO: call a dedicated chain to generate a learning plan.
    print("[TODO] Learn mode plan generation is not implemented yet.")


def _env_offline_mode() -> bool:
    """Return the initial offline mode based on the OFFLINE_MODE env var."""

    val = os.getenv("OFFLINE_MODE", "").lower()
    return val in {"1", "true", "yes"}


def main() -> None:
    """Entry point for the CLI application."""

    print("=== Interview Prep AI (Local) ===")
    print("This is a scaffolded CLI. Modes are wired but logic is minimal.\n")

    # Initialize MLflow for the session.
    tracker.init_mlflow()
    tracker.start_run(run_name="cli_session")

    last_mock_session: Optional[MockInterviewSession] = None

    try:
        # TODO: make these paths configurable or interactive.
        base_data_dir = "data"

        print("[INFO] Loading documents from data directory...")
        docs = ingestion.load_all_session_docs(base_data_dir)
        print(f"[INFO] Loaded {len(docs)} documents.")

        print("[INFO] Building in-memory index...")
        index = retriever.build_index(docs)
        r = retriever.get_retriever(index)

        if index is None:
            print("[WARN] No documents were indexed; RAG-based features will be limited.")

        offline_mode = _env_offline_mode()
        print(f"[INFO] Offline mode is {'ON' if offline_mode else 'OFF'}.")

        print("[INFO] Setting up LLM client...")
        llm = chain.get_llm(offline_mode=offline_mode)

        while True:
            print("\nMain Menu - Select a mode:")
            print("  1) Mock Interview")
            print("  2) Research")
            print("  3) Learn")
            print("  4) Toggle offline mode")
            print("  q) Quit")
            choice = input("Select an option: ").strip().lower()

            if choice == "q":
                print("Good luck with your interviews!")
                break

            if choice == "1":
                last_mock_session = run_mock_mode(r, llm)
            elif choice == "2":
                run_research_mode(r, llm)
            elif choice == "3":
                run_learn_mode(last_mock_session, r, llm)
            elif choice == "4":
                offline_mode = not offline_mode
                print(f"[INFO] Offline mode is now {'ON' if offline_mode else 'OFF'}.")
                llm = chain.get_llm(offline_mode=offline_mode)
            else:
                print("[WARN] Unknown option.")

    finally:
        tracker.end_run()


if __name__ == "__main__":
    main()
