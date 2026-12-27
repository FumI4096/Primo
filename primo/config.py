from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"
STATIC_DIR = Path(__file__).resolve().parent / "static"

load_dotenv(PROJECT_ROOT / ".env")

PRIMO_VOICES: dict[str, str] = {
    "ava": "en-US-AvaMultilingualNeural",
    "emma": "en-US-EmmaMultilingualNeural",
    "andrew": "en-US-AndrewMultilingualNeural",
    "aria": "en-US-AriaNeural",
    "sonia": "en-GB-SoniaNeural",
}

# Keep pitch at +0Hz so neural voices sound completely natural and human
MOOD_PROSODY: dict[str, tuple[str, str]] = {
    "happy": ("+2%", "+0Hz"),
    "excited": ("+4%", "+0Hz"),
    "curious": ("+0%", "+0Hz"),
    "sad": ("-4%", "+0Hz"),
    "sleepy": ("-6%", "+0Hz"),
    "neutral": ("+0%", "+0Hz"),
}


def _parse_allowed_dirs() -> tuple[Path, ...]:
    raw = os.getenv("PRIMO_ALLOWED_DIRS", "").strip()
    if raw:
        parts = [Path(p.strip()).resolve() for p in raw.split(";") if p.strip()]
        if parts:
            return tuple(parts)
    return (PROJECT_ROOT.resolve(),)


@dataclass(frozen=True)
class APIConfig:
    """Gemini API and external HTTP/TTS request configuration."""

    gemini_api_key: str = field(repr=False)
    model: str
    thinking_level: str
    temperature: float
    max_steps: int
    max_retries: int
    retry_delay_sec: float
    default_voice: str
    tts_max_chars: int
    web_timeout_sec: int

    @property
    def has_api_key(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key != "your_api_key_here")


@dataclass(frozen=True)
class PrimoConfig:
    api: APIConfig
    web_host: str
    web_port: int
    allowed_dirs: tuple[Path, ...]
    memory_file: Path
    history_file: Path

    @property
    def has_api_key(self) -> bool:
        return self.api.has_api_key


def load_config() -> PrimoConfig:
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    api = APIConfig(
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        model=os.getenv("PRIMO_MODEL", "gemini-3.5-flash-lite").strip(),
        thinking_level=os.getenv("PRIMO_THINKING_LEVEL", "LOW").strip().upper(),
        temperature=float(os.getenv("PRIMO_TEMPERATURE", "0.7")),
        max_steps=int(os.getenv("PRIMO_MAX_STEPS", "10")),
        max_retries=int(os.getenv("PRIMO_API_MAX_RETRIES", "3")),
        retry_delay_sec=float(os.getenv("PRIMO_API_RETRY_DELAY", "1.5")),
        default_voice=os.getenv("PRIMO_DEFAULT_VOICE", "ava").strip().lower(),
        tts_max_chars=int(os.getenv("PRIMO_TTS_MAX_CHARS", "600")),
        web_timeout_sec=int(os.getenv("PRIMO_WEB_TIMEOUT", "12")),
    )
    return PrimoConfig(
        api=api,
        web_host=os.getenv("PRIMO_WEB_HOST", "127.0.0.1").strip(),
        web_port=int(os.getenv("PRIMO_WEB_PORT", "8000")),
        allowed_dirs=_parse_allowed_dirs(),
        memory_file=PROJECT_ROOT / "primo_memory.json",
        history_file=PROJECT_ROOT / "primo_history.json",
    )


settings = load_config()
