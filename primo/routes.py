"""API Router (FastAPI equivalent of Flask Blueprints) for Primo's endpoints."""

from __future__ import annotations

import asyncio
import base64
import json
import threading
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
import edge_tts

from primo.agent import PrimoAgent
from primo.body import ROOM_LIMIT_CM, RobotBody
from primo.config import MOOD_PROSODY, PRIMO_VOICES, settings
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, WorkspaceTools


router = APIRouter(prefix="/api", tags=["primo"])

MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB cap for webcam snapshots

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


def _decode_image_data_url(data_url: str | None) -> tuple[bytes | None, str]:
    if not data_url:
        return None, "image/jpeg"
    raw = data_url.strip()
    mime = "image/jpeg"
    if raw.startswith("data:") and "," in raw:
        header, raw = raw.split(",", 1)
        if ";" in header:
            mime = header[5:].split(";", 1)[0] or "image/jpeg"
    if mime not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(status_code=400, detail="Unsupported image format.")
    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Invalid base64 image data.") from exc
    if len(decoded) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Camera snapshot exceeds 2 MB limit.")
    return decoded, mime


class ChatRequest(BaseModel):
    message: str
    image_data: str | None = None


class MoveRequest(BaseModel):
    direction: str
    duration_sec: float = 0.6
    speed: int = 60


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

    image_bytes, image_mime = _decode_image_data_url(req.image_data)

    def _run() -> tuple[str, list[str], dict]:
        with _lock:
            agent = _get_agent()
            reply, actions = agent.chat(
                text,
                image_bytes=image_bytes,
                image_mime=image_mime,
            )
            return reply, actions, snapshot_state()

    try:
        reply, actions, state = await asyncio.to_thread(_run)
        return {"reply": reply, "actions": actions, "state": state}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/chat/stream")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    """Stream live JARVIS HUD events (phases, tool activity, showcases, final reply) via SSE."""
    text = req.message.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    image_bytes, image_mime = _decode_image_data_url(req.image_data)
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    def push(event: dict[str, Any] | None) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, event)

    def _worker() -> None:
        try:
            with _lock:
                agent = _get_agent()
                if image_bytes and req.image_data:
                    push(
                        {
                            "type": "showcase",
                            "showcase": {
                                "kind": "camera",
                                "title": "OPTICAL CAPTURE // LIVE FRAME",
                                "image_data": req.image_data,
                            },
                        }
                    )
                reply, actions = agent.chat(
                    text,
                    image_bytes=image_bytes,
                    image_mime=image_mime,
                    on_event=push,
                )
                push(
                    {
                        "type": "done",
                        "reply": reply,
                        "actions": actions,
                        "state": snapshot_state(),
                    }
                )
        except Exception as exc:  # noqa: BLE001
            push({"type": "error", "detail": str(exc)})
        finally:
            push(None)

    threading.Thread(target=_worker, daemon=True).start()

    async def event_generator():
        while True:
            item = await queue.get()
            if item is None:
                break
            yield f"data: {json.dumps(item, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/body/move")
def manual_move(req: MoveRequest) -> dict:
    with _lock:
        result = _body.drive(req.direction, req.duration_sec, req.speed)
        _body.pop_action_log()
        if not result.get("ok"):
            raise HTTPException(
                status_code=400,
                detail=result.get("error") or result.get("reason", "Move failed"),
            )
        return {"ok": True, "result": result, "state": snapshot_state()}


@router.post("/body/recharge")
def recharge_body() -> dict:
    with _lock:
        result = _body.recharge()
        _body.pop_action_log()
        return {"ok": True, "result": result, "state": snapshot_state()}


@router.post("/tts")
async def synthesize_speech(req: TTSRequest) -> Response:
    text = req.text.strip()[: settings.api.tts_max_chars]
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    default_voice_id = PRIMO_VOICES.get(settings.api.default_voice, PRIMO_VOICES["ava"])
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
