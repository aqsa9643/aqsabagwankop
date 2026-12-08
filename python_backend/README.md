# Elite Study Room — Python FastAPI AI Service & Cloud Setup Guide

This directory contains a standalone Python FastAPI backend (`main.py`) for the AI Study Assistant and PDF Q&A service.

## Running Locally

```bash
cd python_backend
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
export GEMINI_API_KEY="your-gemini-api-key"
uvicorn main:app --reload --port 8000
```

## Free Cloud Deployment (Render / Railway / Google Cloud Run)

1. Push this repository to GitHub (or deploy `python_backend/` directly).
2. Create a new Python Web Service on Render, Railway, or Cloud Run.
3. Set Build Command: `pip install -r requirements.txt`
4. Set Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Add Environment Variable: `GEMINI_API_KEY` (and `ALLOWED_ORIGINS` set to your frontend URL).
6. In the main web app's Secrets/Environment panel, set `PYTHON_API_URL` to your deployed FastAPI URL.
   If `PYTHON_API_URL` is omitted, the main Express server automatically handles all AI & PDF endpoints directly.
