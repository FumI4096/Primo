"""API Router (FastAPI equivalent of Flask Blueprints) for Primo's endpoints."""

from __future__ import annotations

import asyncio
import base64
import json
import re
import threading
import time
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
import edge_tts

from primo.agent import PrimoAgent
from primo.body import ROOM_LIMIT_CM, RobotBody
from primo.config import MOOD_PROSODY, PRIMO_VOICES, settings
from primo.memory import ChatHistoryStore, PrimoMemory
from primo.tools import ResearchTools, ShowcaseTools, SystemPulseTools, WorkspaceTools


router = APIRouter(prefix="/api", tags=["primo"])

MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB cap for webcam snapshots
MAX_AUDIO_BYTES = 5 * 1024 * 1024  # 5 MB cap for voice recordings
WAKE_PATTERN = re.compile(r"\b(?:hey|hi|ok|okay)?\s*primo\b[\s,.:!?-]*", re.IGNORECASE)

_lock = threading.Lock()
_body = RobotBody()
_memory = PrimoMemory(settings.memory_file)
_history = ChatHistoryStore(settings.history_file)
_workspace = WorkspaceTools(body=_body)
_research = ResearchTools(body=_body)
_showcase = ShowcaseTools(body=_body)
_system_pulse = SystemPulseTools(workspace=_workspace, body=_body)
_agent: PrimoAgent | None = None
_last_proactive_at: float = time.time()
_last_pc_alert_at: float = 0.0


def _get_agent() -> PrimoAgent:
    global _agent
    if _agent is None:
        _agent = PrimoAgent(
            body=_body,
            memory=_memory,
            workspace=_workspace,
            research=_research,
            showcase=_showcase,
            system_pulse=_system_pulse,
            thinking_level=_runtime_cfg["thinking_level"],
        )
        _agent.temperature = _runtime_cfg["temperature"]
        _agent.max_steps = _runtime_cfg["max_steps"]
        _agent.seed_history(_history.list_all())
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
        "memory_items": _memory.recall_items(),
        "messages": _history.list_all(),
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


def _decode_audio_data_url(data_url: str | None) -> tuple[bytes | None, str]:
    if not data_url:
        return None, "audio/webm"
    raw = data_url.strip()
    mime = "audio/webm"
    if raw.startswith("data:") and "," in raw:
        header, raw = raw.split(",", 1)
        if ";" in header:
            mime = header[5:].split(";", 1)[0] or "audio/webm"
    if mime not in ("audio/webm", "audio/ogg", "audio/mp4", "audio/wav", "audio/mpeg"):
        raise HTTPException(status_code=400, detail="Unsupported audio format.")
    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Invalid base64 audio data.") from exc
    if len(decoded) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Voice clip exceeds 5 MB limit.")
    return decoded, mime


def parse_wake_transcript(transcript: str) -> tuple[bool, str]:
    """Check if a transcript contains the 'Hey Primo' / 'Primo' wake word and extract any command."""
    match = WAKE_PATTERN.search(transcript or "")
    if not match:
        return False, ""
    after = transcript[match.end() :].strip()
    return True, after


class ChatRequest(BaseModel):
    message: str = ""
    image_data: str | None = None
    audio_data: str | None = None


class WakeRequest(BaseModel):
    audio_data: str


class MemoryAddRequest(BaseModel):
    fact: str
    category: str = "general"


class RuntimeConfigUpdate(BaseModel):
    thinking_level: str | None = None
    temperature: float | None = None
    max_steps: int | None = None
    default_voice: str | None = None
    proactive_enabled: bool | None = None
    checkin_interval_min: int | None = None


class ProactiveCheckRequest(BaseModel):
    force: bool = False
    idle_minutes: float = 0.0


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


# Live runtime overrides (applied without exposing GEMINI_API_KEY)
_runtime_cfg: dict[str, Any] = {
    "thinking_level": settings.api.thinking_level,
    "temperature": settings.api.temperature,
    "max_steps": settings.api.max_steps,
    "default_voice": settings.api.default_voice,
    "proactive_enabled": True,
    "checkin_interval_min": 30,
}


@router.get("/config")
def get_config() -> dict:
    return {
        "api_key_configured": settings.has_api_key,
        "thinking_level": _runtime_cfg["thinking_level"],
        "temperature": _runtime_cfg["temperature"],
        "max_steps": _runtime_cfg["max_steps"],
        "default_voice": _runtime_cfg["default_voice"],
        "proactive_enabled": _runtime_cfg["proactive_enabled"],
        "checkin_interval_min": _runtime_cfg["checkin_interval_min"],
        "available_voices": list(PRIMO_VOICES.keys()),
        "web_host": settings.web_host,
        "web_port": settings.web_port,
        "allowed_dirs": [str(d) for d in _workspace.allowed_dirs],
        "security": {
            "secret_file_guard": True,
            "ssrf_shield": True,
            "localhost_only": settings.web_host in ("127.0.0.1", "localhost"),
        },
    }


@router.patch("/config")
def update_config(req: RuntimeConfigUpdate) -> dict:
    from google.genai import types

    with _lock:
        if req.thinking_level is not None:
            level = req.thinking_level.strip().upper()
            if level not in ("MINIMAL", "LOW", "MEDIUM", "HIGH"):
                raise HTTPException(status_code=400, detail="Invalid thinking_level.")
            _runtime_cfg["thinking_level"] = level
            if _agent is not None:
                _agent.thinking_level = types.ThinkingLevel[level]

        if req.temperature is not None:
            temp = max(0.0, min(1.5, float(req.temperature)))
            _runtime_cfg["temperature"] = round(temp, 2)
            if _agent is not None:
                _agent.temperature = _runtime_cfg["temperature"]

        if req.max_steps is not None:
            steps = max(2, min(20, int(req.max_steps)))
            _runtime_cfg["max_steps"] = steps
            if _agent is not None:
                _agent.max_steps = steps

        if req.default_voice is not None:
            v = req.default_voice.strip().lower()
            if v not in PRIMO_VOICES:
                raise HTTPException(status_code=400, detail="Invalid voice preset.")
            _runtime_cfg["default_voice"] = v

        if req.proactive_enabled is not None:
            _runtime_cfg["proactive_enabled"] = bool(req.proactive_enabled)

        if req.checkin_interval_min is not None:
            _runtime_cfg["checkin_interval_min"] = max(5, min(120, int(req.checkin_interval_min)))

        return {"ok": True, "config": get_config()}


@router.get("/system/pulse")
def get_system_pulse_route() -> dict:
    """Fast read-only PC System Pulse endpoint polled by Primo's HUD."""
    try:
        return _system_pulse.read_pulse_snapshot(include_processes=False)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/proactive/check")
async def proactive_check(req: ProactiveCheckRequest) -> dict:
    """Proactive Desk Buddy heartbeat — checks PC stress, low laptop battery, or wellness timer."""
    global _last_proactive_at, _last_pc_alert_at

    if not req.force and not _runtime_cfg["proactive_enabled"]:
        return {"triggered": False}

    pulse = _system_pulse.read_pulse_snapshot(include_processes=True)
    now = time.time()
    trigger_reason = ""
    showcase_payload = None

    if pulse["status"] == "STRESSED" and (req.force or (now - _last_pc_alert_at) > 600):
        trigger_reason = (
            f"Your human's PC is running hot/heavy right now "
            f"(CPU {pulse['cpu_pct']}%, RAM {pulse['ram_pct']}%). "
            f"Top apps: {', '.join(p['name'] for p in pulse.get('top_processes', [])[:3])}. "
            "Warmly warn them in 1-2 short English sentences and offer to help."
        )
        showcase_payload = {
            "kind": "system_pulse",
            "title": f"SYSTEM PULSE ALERT // {pulse['status']}",
            "pulse": pulse,
        }
        _last_pc_alert_at = now
    elif (
        pulse["pc_battery_pct"] is not None
        and pulse["pc_battery_pct"] <= 20
        and pulse["pc_plugged_in"] is False
        and (req.force or (now - _last_pc_alert_at) > 600)
    ):
        trigger_reason = (
            f"Your human's laptop battery is low ({pulse['pc_battery_pct']:.0f}% and unplugged). "
            "Remind them warmly in 1-2 short English sentences to grab their charger."
        )
        showcase_payload = {
            "kind": "system_pulse",
            "title": "SYSTEM PULSE // LOW LAPTOP BATTERY",
            "pulse": pulse,
        }
        _last_pc_alert_at = now
    elif req.force or (now - _last_proactive_at) >= _runtime_cfg["checkin_interval_min"] * 60:
        memories = _memory.recall_all()
        mem_hint = f" Known facts about your human: {'; '.join(memories[-3:])}." if memories else ""
        trigger_reason = (
            f"Proactive Desk Buddy check-in! Your human's PC is currently {pulse['status']} "
            f"(CPU {pulse['cpu_pct']}%, RAM {pulse['ram_pct']}%).{mem_hint} "
            "Give a warm, brief 1-2 sentence companion check-in in English—remind them to hydrate, "
            "stretch, or ask how their work/studies are going."
        )
        if req.force:
            showcase_payload = {
                "kind": "system_pulse",
                "title": f"SYSTEM PULSE // {pulse['status']}",
                "pulse": pulse,
            }
    else:
        return {"triggered": False, "pulse": pulse}

    def _run() -> tuple[str, list[str], dict]:
        with _lock:
            agent = _get_agent()
            reply, actions = agent.chat(f"[PROACTIVE CHECK-IN TRIGGER] {trigger_reason}")
            _history.append("primo", reply, actions or ["Proactive Desk Buddy check-in"])
            return reply, actions or ["Proactive Desk Buddy check-in"], snapshot_state()

    try:
        reply, actions, state = await asyncio.to_thread(_run)
        _last_proactive_at = now
        return {
            "triggered": True,
            "reply": reply,
            "actions": actions,
            "showcase": showcase_payload,
            "pulse": pulse,
            "state": state,
        }
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/memories")
def add_memory(req: MemoryAddRequest) -> dict:
    with _lock:
        result = _memory.remember(req.fact, req.category)
        if not result.get("ok"):
            raise HTTPException(status_code=400, detail=result.get("error", "Invalid memory."))
        return {"ok": True, "state": snapshot_state()}


@router.delete("/memories/{index}")
def delete_memory(index: int) -> dict:
    with _lock:
        result = _memory.delete_at(index)
        if not result.get("ok"):
            raise HTTPException(status_code=404, detail=result.get("error", "Memory not found."))
        return {"ok": True, "state": snapshot_state()}


@router.post("/wake")
async def check_wake_word(req: WakeRequest) -> dict:
    """Transcribe a short voice clip and check for the 'Hey Primo' wake word."""
    audio_bytes, audio_mime = _decode_audio_data_url(req.audio_data)
    if not audio_bytes:
        return {"triggered": False, "transcript": "", "command": ""}

    def _run() -> str:
        agent = _get_agent()
        return agent.transcribe_audio(audio_bytes, audio_mime)

    try:
        transcript = await asyncio.to_thread(_run)
    except Exception:  # noqa: BLE001
        return {"triggered": False, "transcript": "", "command": ""}

    triggered, command = parse_wake_transcript(transcript)
    return {"triggered": triggered, "transcript": transcript, "command": command}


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
            _history.append("user", text)
            _history.append("primo", reply, actions)
            return reply, actions, snapshot_state()

    try:
        reply, actions, state = await asyncio.to_thread(_run)
        return {"reply": reply, "actions": actions, "state": state}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/chat/stream")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    """Stream live JARVIS HUD events (transcript, phases, tools, showcases, final reply) via SSE."""
    text = req.message.strip()
    audio_bytes, audio_mime = _decode_audio_data_url(req.audio_data)
    if not text and not audio_bytes:
        raise HTTPException(status_code=400, detail="Message or voice audio is required.")

    image_bytes, image_mime = _decode_image_data_url(req.image_data)
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[dict[str, Any] | None] = asyncio.Queue()

    def push(event: dict[str, Any] | None) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, event)

    def _worker() -> None:
        try:
            with _lock:
                agent = _get_agent()
                user_text = text
                transcript_holder: list[str] = []
                transcribe_thread: threading.Thread | None = None

                # Run transcription in parallel with agent.chat() so voice replies have zero extra latency!
                if audio_bytes and not user_text:
                    def _transcribe_bg() -> None:
                        try:
                            spoken = agent.transcribe_audio(audio_bytes, audio_mime)
                            if spoken:
                                transcript_holder.append(spoken)
                                push({"type": "transcript", "text": spoken})
                        except Exception:  # noqa: BLE001
                            pass

                    transcribe_thread = threading.Thread(target=_transcribe_bg, daemon=True)
                    transcribe_thread.start()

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
                    user_text,
                    image_bytes=image_bytes,
                    image_mime=image_mime,
                    audio_bytes=audio_bytes if not user_text else None,
                    audio_mime=audio_mime,
                    on_event=push,
                )

                if transcribe_thread is not None:
                    transcribe_thread.join(timeout=1.5)
                    if transcript_holder:
                        user_text = transcript_holder[0]

                _history.append("user", user_text or "[Voice message]")
                _history.append("primo", reply, actions)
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


@router.get("/tts/stream")
async def stream_speech(
    text: str,
    voice: str = settings.api.default_voice,
    mood: str = "neutral",
) -> StreamingResponse:
    """Stream MP3 audio chunks immediately as they arrive (~0.5s first-audio latency)."""
    clean = text.strip()[: settings.api.tts_max_chars]
    if not clean:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    default_voice_id = PRIMO_VOICES.get(settings.api.default_voice, PRIMO_VOICES["ava"])
    voice_id = PRIMO_VOICES.get(voice.lower().strip(), default_voice_id)
    rate, pitch = MOOD_PROSODY.get(mood.lower().strip(), MOOD_PROSODY["neutral"])

    async def audio_chunks():
        comm = edge_tts.Communicate(clean, voice_id, rate=rate, pitch=pitch)
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                yield chunk["data"]

    return StreamingResponse(
        audio_chunks(),
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )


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
    global _body, _workspace, _research, _showcase, _system_pulse, _agent
    with _lock:
        _body = RobotBody()
        _workspace = WorkspaceTools(body=_body)
        _research = ResearchTools(body=_body)
        _showcase = ShowcaseTools(body=_body)
        _system_pulse = SystemPulseTools(workspace=_workspace, body=_body)
        _history.clear()
        _agent = None
        return {"ok": True, "state": snapshot_state()}
