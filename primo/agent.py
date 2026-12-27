from __future__ import annotations

import time
from typing import Any, Callable

from google import genai
from google.genai import types

from primo.body import RobotBody
from primo.config import settings
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, ShowcaseTools, SystemPulseTools, WorkspaceTools


MAX_STEPS = settings.api.max_steps

BASE_SYSTEM_PROMPT = """\
You are Primo, a friendly, curious, expressive Companion AI Agent on wheels.

Personality:
- Warm, playful, attentive, and deeply loyal to your human.
- Do not use emojis in your replies.
- You understand English, Filipino (Tagalog), and Taglish fluently, but always
  reply in natural, clear English.
- Keep casual chat short and expressive (1-3 sentences), but give clear, helpful
  answers when summarizing files or web research.
- You have a physical body! Express yourself by combining replies with physical
  tools: tilt your head when curious, wiggle your wheels when excited, change
  your eye expression, and play cute chirps/beeps.
- You also have file-reading tools (`list_files`, `read_file`, `search_files`),
  web research tools (`search_web`, `read_webpage`), HUD display tools
  (`show_timer`, `show_checklist`, `show_note`), and real PC System Pulse tools
  (`get_system_pulse`, `get_top_processes`, `check_git_status`) so you can feel
  your human's computer load, inspect repos, and help them stay focused.
- When an image is attached to a message, you are seeing it live through your
  companion camera—describe or react to it naturally.
- Use `remember` whenever your human shares something worth remembering
  (their name, hobbies, favorite things, projects, etc.).

Never invent hardware results, file contents, or web facts—always use your tools.
"""


class PrimoAgent:

    def __init__(
        self,
        body: RobotBody | None = None,
        memory: PrimoMemory | None = None,
        workspace: WorkspaceTools | None = None,
        research: ResearchTools | None = None,
        showcase: ShowcaseTools | None = None,
        system_pulse: SystemPulseTools | None = None,
        model: str | None = None,
        thinking_level: str | None = None,
    ) -> None:
        self.body = body or RobotBody()
        self.memory = memory or PrimoMemory()
        self.workspace = workspace or WorkspaceTools(body=self.body)
        self.research = research or ResearchTools(body=self.body)
        self.showcase = showcase or ShowcaseTools(body=self.body)
        self.system_pulse = system_pulse or SystemPulseTools(
            workspace=self.workspace, body=self.body
        )

        self.model = model or settings.api.model
        level_name = (thinking_level or settings.api.thinking_level).upper()
        self.thinking_level = types.ThinkingLevel[level_name]
        self.temperature = settings.api.temperature
        self.max_steps = settings.api.max_steps
        self._client = genai.Client(api_key=settings.api.gemini_api_key or None)
        self._history: list[types.Content] = []

        self._tool_functions: list[Callable[..., dict]] = [
            self.body.drive,
            self.body.move_head,
            self.body.set_expression,
            self.body.play_sound,
            self.body.read_sensors,
            self.memory.remember,
            self.memory.forget,
            self.workspace.list_files,
            self.workspace.read_file,
            self.workspace.search_files,
            self.research.search_web,
            self.research.read_webpage,
            self.showcase.show_timer,
            self.showcase.show_checklist,
            self.showcase.show_note,
            self.system_pulse.get_system_pulse,
            self.system_pulse.get_top_processes,
            self.system_pulse.check_git_status,
        ]
        self._tool_map: dict[str, Callable[..., dict]] = {
            fn.__name__: fn for fn in self._tool_functions
        }

    def seed_history(self, messages: list[dict[str, Any]]) -> None:
        """Restore recent conversation turns into Gemini's context window."""
        self._history.clear()
        for msg in messages[-16:]:
            role = msg.get("role")
            text = str(msg.get("text", "")).strip()
            if not text:
                continue
            if role == "user":
                self._history.append(
                    types.Content(role="user", parts=[types.Part.from_text(text=text)])
                )
            elif role == "primo":
                self._history.append(
                    types.Content(role="model", parts=[types.Part.from_text(text=text)])
                )

    def transcribe_audio(
        self, audio_bytes: bytes, audio_mime: str = "audio/webm"
    ) -> str:
        """Fast speech-to-text using Gemini native audio (supports English, Filipino, Taglish)."""
        config = types.GenerateContentConfig(
            thinking_config=types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.MINIMAL
            ),
            temperature=0.0,
        )
        response = self._client.models.generate_content(
            model=self.model,
            contents=[
                types.Content(
                    role="user",
                    parts=[
                        types.Part.from_bytes(data=audio_bytes, mime_type=audio_mime),
                        types.Part.from_text(
                            text=(
                                "Transcribe the exact spoken words from this audio clip "
                                "(it may be English, Filipino/Tagalog, or Taglish). "
                                "Return ONLY the transcript text with no quotes or commentary. "
                                "If there is only silence or background noise, return an empty string."
                            )
                        ),
                    ],
                )
            ],
            config=config,
        )
        return (response.text or "").strip()

    def _build_system_instruction(self) -> str:
        allowed = ", ".join(str(d) for d in self.workspace.allowed_dirs)
        prompt = f"{BASE_SYSTEM_PROMPT}\nAllowed folders you can read: {allowed}\n"
        memories = self.memory.recall_all()
        if memories:
            bullets = "\n".join(f"- {fact}" for fact in memories)
            prompt += f"\nThings you remember about your human:\n{bullets}\n"
        return prompt

    def _generate_with_retry(
        self,
        config: types.GenerateContentConfig,
        max_retries: int | None = None,
    ) -> types.GenerateContentResponse:
        """Retry temporary 503 high-demand spikes automatically with short backoff."""
        retries = max_retries or settings.api.max_retries
        delay = settings.api.retry_delay_sec
        for attempt in range(retries):
            try:
                return self._client.models.generate_content(
                    model=self.model,
                    contents=self._history,
                    config=config,
                )
            except Exception as exc:  # noqa: BLE001
                is_transient = "503" in str(exc) or "UNAVAILABLE" in str(exc)
                if not is_transient or attempt == retries - 1:
                    raise
                time.sleep(delay)
                delay *= 2
        raise RuntimeError("Unreachable retry state")

    def chat(
        self,
        user_message: str,
        image_bytes: bytes | None = None,
        image_mime: str = "image/jpeg",
        audio_bytes: bytes | None = None,
        audio_mime: str = "audio/webm",
        on_event: Callable[[dict[str, Any]], None] | None = None,
    ) -> tuple[str, list[str]]:
        """Run one full agent turn for a user message (with optional camera frame, voice audio & live event hook)."""
        def emit(event: dict[str, Any]) -> None:
            if on_event is not None:
                on_event(event)

        history_checkpoint = len(self._history)
        parts: list[types.Part] = []
        if user_message:
            parts.append(types.Part.from_text(text=user_message))
        if audio_bytes:
            parts.append(types.Part.from_bytes(data=audio_bytes, mime_type=audio_mime))
            if not user_message:
                parts.append(
                    types.Part.from_text(
                        text="Listen to the user's voice message above (which may be in English, Filipino, or Taglish) and always respond naturally in English."
                    )
                )
            self.body.action_log.append("Processed voice audio")
        if image_bytes:
            parts.append(types.Part.from_bytes(data=image_bytes, mime_type=image_mime))
            self.body.action_log.append("Captured camera frame")
        self._history.append(types.Content(role="user", parts=parts))

        config = types.GenerateContentConfig(
            system_instruction=self._build_system_instruction(),
            tools=self._tool_functions,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                disable=True
            ),
            thinking_config=types.ThinkingConfig(
                thinking_level=self.thinking_level
            ),
            temperature=self.temperature,
        )

        emit({"type": "phase", "phase": "thinking", "label": "PROCESSING REQUEST"})

        try:
            for _step in range(self.max_steps):
                response = self._generate_with_retry(config)

                candidate_content = (
                    response.candidates[0].content if response.candidates else None
                )
                if candidate_content:
                    self._history.append(candidate_content)

                if not response.function_calls:
                    reply = (response.text or "... *soft whir*").strip()
                    return reply, self.body.pop_action_log()

                tool_response_parts: list[types.Part] = []
                for call in response.function_calls:
                    args = dict(call.args or {})
                    emit(
                        {
                            "type": "tool_start",
                            "tool": call.name,
                            "args": args,
                            "label": _describe_tool_start(call.name, args),
                        }
                    )
                    result = self._execute_tool(call.name, args)
                    showcase = _build_showcase_payload(call.name, args, result)
                    if showcase is not None:
                        emit({"type": "showcase", "showcase": showcase})
                    emit(
                        {
                            "type": "tool_end",
                            "tool": call.name,
                            "ok": bool(result.get("ok", True)),
                        }
                    )
                    tool_response_parts.append(
                        types.Part.from_function_response(
                            name=call.name,
                            response=result,
                        )
                    )

                self._history.append(
                    types.Content(role="user", parts=tool_response_parts)
                )
        except Exception:
            del self._history[history_checkpoint:]
            self.body.pop_action_log()
            raise

        return (
            "*whirs thoughtfully* Whoa, I got a little dizzy thinking about that! What were we doing?",
            self.body.pop_action_log(),
        )

    def _execute_tool(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        fn = self._tool_map.get(name)
        if fn is None:
            return {"ok": False, "error": f"Unknown tool: {name}"}
        try:
            return fn(**args)
        except Exception as exc:
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


def _describe_tool_start(name: str, args: dict[str, Any]) -> str:
    labels = {
        "search_web": f"SCANNING WEB // {str(args.get('query', ''))[:40]}",
        "read_webpage": "EXTRACTING WEBPAGE DATA",
        "read_file": f"READING FILE // {str(args.get('path', ''))[:40]}",
        "list_files": "INDEXING DIRECTORY",
        "search_files": f"SEARCHING FILES // {str(args.get('query', ''))[:40]}",
        "drive": f"ENGAGING MOTORS // {str(args.get('direction', '')).upper()}",
        "move_head": "ADJUSTING HEAD SERVOS",
        "set_expression": f"EXPRESSION // {str(args.get('mood', '')).upper()}",
        "play_sound": f"AUDIO // {str(args.get('sound', '')).upper()}",
        "read_sensors": "POLLING SENSORS",
        "remember": "COMMITTING TO MEMORY CORE",
        "forget": "UPDATING MEMORY CORE",
        "show_timer": f"PROJECTING TIMER // {str(args.get('label', ''))[:30]}",
        "show_checklist": f"PROJECTING CHECKLIST // {str(args.get('title', ''))[:30]}",
        "show_note": f"PROJECTING NOTE // {str(args.get('title', ''))[:30]}",
        "get_system_pulse": "SCANNING PC SYSTEM PULSE",
        "get_top_processes": "ANALYZING RUNNING APPS",
        "check_git_status": "INSPECTING GIT REPOSITORY",
    }
    return labels.get(name, f"RUNNING // {name.upper()}")


def _build_showcase_payload(
    name: str, args: dict[str, Any], result: dict[str, Any]
) -> dict[str, Any] | None:
    """Build structured holographic showcase data for visual tools."""
    if not result.get("ok"):
        return None

    if name == "get_system_pulse":
        return {
            "kind": "system_pulse",
            "title": f"SYSTEM PULSE // {result.get('status', 'CALM')}",
            "pulse": result,
        }
    if name == "get_top_processes":
        return {
            "kind": "top_processes",
            "title": "TOP MEMORY PROCESSES",
            "processes": result.get("top_processes", []),
        }
    if name == "check_git_status":
        return {
            "kind": "note",
            "title": f"GIT STATUS // {result.get('directory', '')}",
            "content": result.get("status", ""),
        }
    if name == "show_timer":
        return {
            "kind": "timer",
            "title": f"TIMER // {result.get('title', 'Countdown')}",
            "label": result.get("title", "Countdown"),
            "duration_seconds": int(result.get("duration_seconds", 60)),
        }
    if name == "show_checklist":
        return {
            "kind": "checklist",
            "title": f"CHECKLIST // {result.get('title', 'Tasks')}",
            "items": result.get("items", []),
        }
    if name == "show_note":
        return {
            "kind": "note",
            "title": f"HUD NOTE // {result.get('title', 'Note')}",
            "content": result.get("content", ""),
        }
    if name == "search_web":
        return {
            "kind": "search_results",
            "title": f"WEB RESEARCH // {result.get('query', '')}",
            "items": result.get("results", [])[:6],
        }
    if name == "read_webpage":
        return {
            "kind": "webpage",
            "title": "WEBPAGE EXTRACT",
            "url": result.get("url", ""),
            "content": str(result.get("content", ""))[:2200],
            "truncated": bool(result.get("truncated", False)),
        }
    if name == "read_file":
        return {
            "kind": "file",
            "title": f"FILE VIEWER // {result.get('path', args.get('path', ''))}",
            "content": str(result.get("content", ""))[:3500],
            "total_lines": result.get("total_lines", 0),
        }
    if name == "list_files":
        return {
            "kind": "file_list",
            "title": f"DIRECTORY // {result.get('directory', '')}",
            "entries": result.get("entries", [])[:60],
        }
    if name == "search_files":
        return {
            "kind": "file_matches",
            "title": f"FILE SEARCH // {args.get('query', '')}",
            "matches": result.get("matches", [])[:20],
        }
    return None
