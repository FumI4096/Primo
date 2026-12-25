"""API Router (FastAPI equivalent of Flask Blueprints) for Primo's endpoints."""

from __future__ import annotations

import asyncio
import threading

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
import edge_tts

from primo.agent import PrimoAgent
from primo.body import ROOM_LIMIT_CM, RobotBody
from primo.config import MOOD_PROSODY, PRIMO_VOICES, settings
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, WorkspaceTools


router = APIRouter(prefix="/api", tags=["primo"])

_lock = threading.Lock()
_body = RobotBody()
_memory = PrimoMemory(settings.memory_file)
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


def snapshot_state() -> dict:
    _get_agent()
    return {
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
    }


class ChatRequest(BaseModel):
    message: str


class TTSRequest(BaseModel):
    text: str
    voice: str = settings.api.default_voice
    mood: str = "neutral"


@router.get("/state")
def get_state() -> dict:
    try:
        return snapshot_state()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/chat")
async def chat(req: ChatRequest) -> dict:
    text = req.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    def _run() -> tuple[str, list[str], dict]:
        with _lock:
            agent = _get_agent()
            reply, actions = agent.chat(text)
            return reply, actions, snapshot_state()

    try:
        reply, actions, state = await asyncio.to_thread(_run)
        return {"reply": reply, "actions": actions, "state": state}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/tts")
async def synthesize_speech(req: TTSRequest) -> Response:
    text = req.text.strip()[: settings.api.tts_max_chars]
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    default_voice_id = PRIMO_VOICES.get(settings.api.default_voice, PRIMO_VOICES["ana"])
    voice_id = PRIMO_VOICES.get(req.voice.lower().strip(), default_voice_id)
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


@router.post("/reset")
def reset_session() -> dict:
    global _body, _workspace, _research, _agent
    with _lock:
        _body = RobotBody()
        _workspace = WorkspaceTools(body=_body)
        _research = ResearchTools(body=_body)
        _agent = None
        return {"ok": True, "state": snapshot_state()}
