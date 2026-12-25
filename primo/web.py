from __future__ import annotations

import asyncio
import os
import threading
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import edge_tts
import uvicorn

from primo.agent import PrimoAgent
from primo.body import ROOM_LIMIT_CM, RobotBody
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, WorkspaceTools


PROJECT_ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = Path(__file__).resolve().parent / "static"

load_dotenv(PROJECT_ROOT / ".env")

app = FastAPI(title="Primo — Companion AI Agent")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

_lock = threading.Lock()
_body = RobotBody()
_memory = PrimoMemory(PROJECT_ROOT / "primo_memory.json")
_workspace = WorkspaceTools(body=_body)
_research = ResearchTools(body=_body)
_agent: PrimoAgent | None = None


def _get_agent() -> PrimoAgent:
    global _agent
    if _agent is None:
        _agent = PrimoAgent(
            body=_body,
            memory=_memory,
            workspace=_workspace,
            research=_research,
        )
    return _agent


def _snapshot_state() -> dict:
    agent = _get_agent()
    return {
        "model": agent.model,
        "room_limit_cm": ROOM_LIMIT_CM,
        "body": {
            "x_cm": _body.x_cm,
            "y_cm": _body.y_cm,
            "heading_deg": _body.heading_deg,
            "head_pan": _body.head_pan,
            "head_tilt": _body.head_tilt,
            "eye_mood": _body.eye_mood,
            "battery_pct": _body.battery_pct,
        },
        "memories": _memory.recall_all(),
        "allowed_dirs": [str(d) for d in _workspace.allowed_dirs],
    }


class ChatRequest(BaseModel):
    message: str


PRIMO_VOICES: dict[str, str] = {
    "ana": "en-US-AnaNeural",
    "ava": "en-US-AvaMultilingualNeural",
    "aria": "en-US-AriaNeural",
    "maisie": "en-GB-MaisieNeural",
    "rosa": "en-PH-RosaNeural",
    "blessica": "fil-PH-BlessicaNeural",
}

MOOD_PROSODY: dict[str, tuple[str, str]] = {
    "happy": ("+6%", "+6Hz"),
    "excited": ("+10%", "+8Hz"),
    "curious": ("+2%", "+4Hz"),
    "sad": ("-8%", "-6Hz"),
    "sleepy": ("-12%", "-8Hz"),
    "neutral": ("+2%", "+2Hz"),
}


class TTSRequest(BaseModel):
    text: str
    voice: str = "ana"
    mood: str = "neutral"


@app.post("/api/tts")
async def synthesize_speech(req: TTSRequest) -> Response:
    text = req.text.strip()[:600]
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    voice_id = PRIMO_VOICES.get(req.voice.lower().strip(), PRIMO_VOICES["ana"])
    rate, pitch = MOOD_PROSODY.get(req.mood.lower().strip(), MOOD_PROSODY["neutral"])

    try:
        comm = edge_tts.Communicate(text, voice_id, rate=rate, pitch=pitch)
        chunks: list[bytes] = []
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
        if not chunks:
            raise RuntimeError("No audio generated.")
        return Response(content=b"".join(chunks), media_type="audio/mpeg")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"TTS failed: {exc}") from exc


@app.get("/")
def serve_home() -> FileResponse:
    return FileResponse(STATIC_DIR / "home.html")


@app.get("/chat")
def serve_chat() -> FileResponse:
    return FileResponse(STATIC_DIR / "chat.html")


@app.get("/api/state")
def get_state() -> dict:
    try:
        return _snapshot_state()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/chat")
async def chat(req: ChatRequest) -> dict:
    text = req.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    def _run() -> tuple[str, list[str], dict]:
        with _lock:
            agent = _get_agent()
            reply, actions = agent.chat(text)
            return reply, actions, _snapshot_state()

    try:
        reply, actions, state = await asyncio.to_thread(_run)
        return {"reply": reply, "actions": actions, "state": state}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/reset")
def reset_session() -> dict:
    global _body, _workspace, _research, _agent
    with _lock:
        _body = RobotBody()
        _workspace = WorkspaceTools(body=_body)
        _research = ResearchTools(body=_body)
        _agent = None
        return {"ok": True, "state": _snapshot_state()}


def main() -> None:
    host = os.getenv("PRIMO_WEB_HOST", "127.0.0.1")
    port = int(os.getenv("PRIMO_WEB_PORT", "8000"))
    print(f"Primo — Companion AI Agent running at http://{host}:{port}")
    uvicorn.run(app, host=host, port=port, log_level="warning")


if __name__ == "__main__":
    main()
