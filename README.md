# Interview Prep AI (Local)

Local, offline-first interview preparation assistant using LangChain, LlamaIndex, MLflow, and a local LLM via Ollama.

## Requirements

- Python 3.11
- pip
- [Ollama](https://ollama.com/) installed and running locally

## Setup

```bash
cd "interview-prep-ai"
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## LLM Setup (Ollama)

1. Install Ollama from their website.
2. Pull at least one model:

```bash
# Local model (good for offline mode)
ollama pull llama3.1:8b

# Optional: cloud-backed model (better quality, requires sign-in)
ollama signin
ollama pull qwen3-coder:480b-cloud
```

3. Make sure the Ollama service is running (usually `ollama serve` or by starting the app).

## Data Layout

- `data/cv.pdf` or `data/cv.txt`: your CV
- `data/job_descriptions/`: job description `.pdf` or `.txt` files
- `data/notes/`: any notes in `.pdf` or `.txt`

## Running the CLI

```bash
python -m src.cli
```

The CLI will:
- Load your documents from `data/`
- Build an in-memory index
- Let you select between different modes
- Log to MLflow when tracking is implemented

Current scaffolded modes:
- Mock Interview: ask a sequence of questions, store your answers, and do a stubbed end-of-session evaluation (logged to MLflow).
- Research: RAG-style chat over your docs (currently simple text prompt with retrieved context).
- Learn: placeholder study plan generator that will use the current session.

## Running the API

There is also a FastAPI backend that exposes the core functionality over HTTP:

```bash
uvicorn src.api:app --reload
```

This will start a server at `http://127.0.0.1:8000` which the frontend connects to.

## Running the Frontend

A React-based web UI is available in the `frontend/` directory:

```bash
cd frontend
npm install
npm run dev
```

This will start a development server at `http://localhost:3000` (default). Make sure the API is running on `http://127.0.0.1:8000` for the frontend to work.

## Offline mode

You can control whether the app prefers local or cloud-backed models:

- By default (no env var), the app:
  - Tries a cloud model via Ollama first (e.g. `qwen3-coder:480b-cloud`).
  - Falls back to the local `llama3.1:8b` model if the cloud model is unavailable.
  - Falls back to a dummy LLM with an explanatory message if Ollama is not reachable.

- To force offline mode (local model only), set:

```bash
export OFFLINE_MODE=1
```

You can also toggle offline mode at runtime from the CLI main menu; the current setting is shown on startup.

## MLflow UI

To explore logged runs:

```bash
mlflow ui --backend-store-uri mlruns
```

Then open `http://127.0.0.1:5000` in your browser.

## Using Aider with this project

1. Make sure you have git initialized in this repo:

```bash
git init
git add .
git commit -m "Initial scaffold"
```

2. Run Aider from the project root (with your virtualenv activated):

```bash
aider src/ingestion.py src/retriever.py
```

You can add or remove files in the command depending on what you want to work on. Aider will use git to track changes so you can safely iterate on the code.

## Notes

- RAG uses all documents loaded in the current session.
- Everything is designed to run locally once dependencies and the Ollama model are installed.
