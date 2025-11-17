# Interview Prep AI

A local, AI-powered interview preparation assistant that helps you prepare for interviews by combining your CV, job descriptions, and past answers into a context-aware interview simulator. Built with LangChain, LlamaIndex, MLflow, and React.

## Features

- **📚 Research Mode**: RAG-powered chat assistant that answers questions about your documents (CV, job descriptions, notes)
- **🎯 Mock Interview Mode**: AI conducts realistic interviews tailored to specific roles and companies, with sequential question generation
- **📖 Learn Mode**: Generates personalized learning plans based on your documents and interview focus
- **💾 Session Management**: Multiple sessions with persistent state, conversation history, and mock interview history
- **🔒 Privacy-First**: All processing happens locally; no data sent to cloud services (unless you choose OpenAI/Azure OpenAI)
- **🎨 Modern Web UI**: Beautiful React-based interface with dark/light mode support

## Requirements

- Python 3.8+
- pip
- Node.js and npm (for the frontend)
- [Ollama](https://ollama.com/) installed and running locally (optional, for local LLM support)

## Setup

### 1. Clone and Install Backend Dependencies

```bash
cd interview-prep-ai
python3 -m venv .venv  # or .env
source .venv/bin/activate  # or source .env/bin/activate
pip install -r requirements.txt
```

### 2. Install Frontend Dependencies

```bash
cd frontend
npm install
cd ..
```

### 3. LLM Setup

The app supports multiple LLM providers:

#### Option A: Ollama (Free, Local)

1. Install Ollama from their website.
2. Pull at least one model:

```bash
# Local model (runs entirely on your machine)
ollama pull llama3.1:8b

# Optional: cloud-backed model (better quality, requires sign-in)
ollama signin
ollama pull qwen3-coder:480b-cloud
```

3. Make sure the Ollama service is running (usually `ollama serve` or by starting the Ollama app).

#### Option B: OpenAI API

Add your OpenAI API key in the app settings (gear icon → Model Configuration). Supports all OpenAI models (default: `gpt-4o-mini`).

#### Option C: Azure OpenAI

Configure your Azure OpenAI endpoint, deployment, API version, and API key in the app settings.

## Data Layout

Place your documents in the `data/` directory:

- `data/cv.pdf` or `data/cv.txt`: your CV/resume
- `data/job_descriptions/`: job description `.pdf` or `.txt` files
- `data/notes/`: any notes in `.pdf` or `.txt` format

You can also upload documents directly through the web UI.

## Running the Application

### Start the Backend API

```bash
uvicorn src.api:app --reload
```

The API will start at `http://127.0.0.1:8000`.

### Start the Frontend

In a separate terminal:

```bash
cd frontend
npm run dev
```

The frontend will start at `http://localhost:5173` (or the port shown in the terminal). Open this URL in your browser.

### Using the CLI (Alternative)

You can also use the command-line interface:

```bash
python -m src.cli
```

## Usage

### Creating a Session

1. Click "+ New Session" in the sidebar
2. Optionally provide a name (otherwise it will auto-generate one)
3. Select documents for this session from the Documents tab
4. Choose your preferred LLM model in Settings (gear icon)

### Research Mode

Ask questions about your documents and get context-aware answers powered by RAG. The conversation history persists across sessions.

### Mock Interview Mode

1. Enter the target role and company (optional)
2. Choose interview type: Behavioral, Technical, or Mixed
3. Optionally provide an interview spec/focus
4. Answer questions as they're generated
5. Get evaluated on clarity, specificity, and STAR adherence
6. View past interviews in the history

### Learn Mode

Generate a personalized learning plan:
1. Specify the number of days
2. Optionally provide a learning focus/spec
3. The AI generates a structured plan based on your documents

## Model Configuration

Switch between models per session via the Settings dropdown:

- **Ollama Cloud**: Uses cloud-backed Ollama models (requires `ollama signin`)
- **Ollama Local**: Uses local Ollama models (no internet required)
- **OpenAI API**: Uses OpenAI models via API key
- **Azure OpenAI**: Uses Azure OpenAI with custom endpoint/deployment

API keys are encrypted before being stored on disk.

## MLflow UI

To explore logged runs and evaluation metrics:

```bash
mlflow ui --backend-store-uri mlruns
```

Then open `http://127.0.0.1:5000` in your browser.

## Architecture

- **Backend**: FastAPI server handling session management, document processing, RAG queries, and LLM interactions
- **Frontend**: React application with Vite for fast development
- **RAG**: LlamaIndex for document indexing and retrieval
- **LLM Integration**: LangChain for LLM abstraction (Ollama, OpenAI, Azure OpenAI)
- **Tracking**: MLflow for logging interview sessions and evaluation metrics
- **Storage**: Local JSON files for session persistence (encrypted API keys)

## Development

### Project Structure

```
interview-prep-ai/
├── src/              # Backend Python code
│   ├── api.py       # FastAPI endpoints
│   ├── chain.py     # LLM and RAG chain logic
│   ├── retriever.py # LlamaIndex index building
│   ├── ingestion.py # Document loading
│   ├── evaluator.py # Answer evaluation
│   └── tracker.py   # MLflow logging
├── frontend/         # React frontend
│   └── src/
│       ├── App.jsx  # Main app component
│       └── components/
└── data/            # User documents (gitignored)
```

### Running Tests

```bash
pytest tests/
```

## Privacy & Security

- All API keys are encrypted before storage
- Documents and session data are stored locally
- No data is sent to cloud services unless you explicitly configure OpenAI/Azure OpenAI
- The `.gitignore` file ensures personal data is never committed

## Troubleshooting

### "LLM client is not available"

- Make sure Ollama is running: `ollama serve` or start the Ollama app
- Verify the model is pulled: `ollama list`
- Check that you've selected a model in Settings

### Frontend can't connect to backend

- Ensure the API is running on `http://127.0.0.1:8000`
- Check that CORS is enabled (it should be by default)
- Verify the Vite proxy configuration in `frontend/vite.config.js`

### Documents not loading

- Make sure files are in `data/` directory
- Check file format (only `.pdf` and `.txt` supported)
- Try uploading through the web UI instead

## License

This project is designed for personal use. See LICENSE file for details.
