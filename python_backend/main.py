import io
import json
import os
import sqlite3
import time
from collections import defaultdict
from typing import List, Literal, Optional

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from pypdf import PdfReader

app = FastAPI(title="Elite Study Room Python AI API", version="1.0.0")

ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
DB_PATH = os.getenv("ELITE_DB_PATH", "../data/elite_study.db")
MODEL_NAME = "gemini-4-hydrogen"

# Simple in-memory rate limiter (25 requests / 60s per IP)
_rate_buckets: dict[str, list[float]] = defaultdict(list)
_pdf_store: dict[str, dict[str, str | int]] = {}


def check_rate_limit(ip: str, limit: int = 25, window_sec: int = 60) -> None:
    now = time.time()
    recent = [t for t in _rate_buckets[ip] if now - t < window_sec]
    if len(recent) >= limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Please wait briefly.")
    recent.append(now)
    _rate_buckets[ip] = recent


def get_facility_context() -> str:
    base = (
        "Facility: Elite Study Rooms (Pune, Kolhapur, Sangli, Satara). "
        "Open daily 06:00 - 22:00. Promo code ELITE2026 gives 10% off first booking."
    )
    if not os.path.exists(DB_PATH):
        return base
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rooms = conn.execute("SELECT name, type, capacity, price FROM rooms WHERE active = 1").fetchall()
        slots = conn.execute("SELECT label, start_time, end_time FROM slots WHERE active = 1").fetchall()
        conn.close()
        room_str = " | ".join(f"{r['name']} ({r['type']}, Rs.{r['price']}, {r['capacity']} seats)" for r in rooms)
        slot_str = " | ".join(f"{s['label']} ({s['start_time']}-{s['end_time']})" for s in slots)
        return f"{base}\nRooms: {room_str}\nSlots: {slot_str}"
    except Exception:
        return base


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class ChatStreamRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    mode: Literal["study", "pdf", "support"] = "study"
    history: List[ChatHistoryItem] = []
    pdfId: Optional[str] = None


@app.get("/health")
def health():
    return {"ok": True, "service": "elite-study-room-fastapi", "geminiConfigured": bool(GEMINI_API_KEY)}


@app.post("/api/chat/pdf/upload")
async def upload_pdf(request: Request, file: UploadFile = File(...)):
    check_rate_limit(request.client.host if request.client else "unknown", limit=15)
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    raw = await file.read()
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="PDF file exceeds 10 MB limit.")

    reader = PdfReader(io.BytesIO(raw))
    pages = [page.extract_text() or "" for page in reader.pages]
    text = "\n".join(pages).strip()
    pdf_id = f"pypdf-{int(time.time() * 1000)}"
    _pdf_store[pdf_id] = {
        "fileName": file.filename,
        "text": text,
        "pageCount": len(reader.pages),
    }
    return {
        "ok": True,
        "pdf": {
            "id": pdf_id,
            "fileName": file.filename,
            "charCount": len(text),
            "pageCount": len(reader.pages),
            "preview": text[:260],
        },
    }


@app.post("/api/chat/stream")
def chat_stream(body: ChatStreamRequest, request: Request):
    check_rate_limit(request.client.host if request.client else "unknown", limit=25)
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY environment variable is missing.")

    client = genai.Client(api_key=GEMINI_API_KEY)
    facility_info = get_facility_context()

    if body.mode == "pdf":
        pdf_entry = _pdf_store.get(body.pdfId or "")
        if not pdf_entry:
            raise HTTPException(status_code=400, detail="Uploaded PDF session not found. Please re-upload your PDF.")
        system_instruction = (
            f"You are the Elite Study Room PDF Study Assistant for '{pdf_entry['fileName']}'. "
            "Answer ONLY using the document text below. Do NOT invent information if the PDF does not contain the answer.\n\n"
            f"{str(pdf_entry['text'])[:24000]}"
        )
    elif body.mode == "support":
        system_instruction = (
            "You are the Smart Student Support Assistant for Elite Study Rooms. "
            "Use only the verified facility data below:\n" + facility_info
        )
    else:
        system_instruction = (
            "You are the Elite Study Room AI Study Assistant supporting Mathematics, Science, English, "
            "Computer Science, and exam preparation with clear step-by-step explanations.\n" + facility_info
        )

    contents = [
        types.Content(
            role="model" if h.role == "assistant" else "user",
            parts=[types.Part.from_text(text=h.content)],
        )
        for h in body.history[-8:]
    ]
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=body.message)]))

    def event_generator():
        try:
            for chunk in client.models.generate_content_stream(
                model=MODEL_NAME,
                contents=contents,
                config=types.GenerateContentConfig(system_instruction=system_instruction),
            ):
                if chunk.text:
                    yield f"data: {json.dumps({'type': 'delta', 'text': chunk.text})}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'error': str(exc)})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
