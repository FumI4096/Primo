"""Primo's AI agent brain powered by the Gemini API (`google-genai`).

Core agent loop:
    1. Send conversation history + tool definitions to Gemini.
    2. If Gemini requests tools (body actions, file reading, web research, memory),
       execute them and feed the results back.
    3. Repeat until Gemini replies with text (or hits MAX_STEPS).
"""

from __future__ import annotations

import os
import time
from typing import Any, Callable

from google import genai
from google.genai import types

from primo.body import RobotBody
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, WorkspaceTools


MAX_STEPS = 10
DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_THINKING_LEVEL = "LOW"

BASE_SYSTEM_PROMPT = """\
You are Primo, a friendly, curious, expressive Companion AI Agent on wheels.

Personality:
- Warm, playful, attentive, and deeply loyal to your human.
- Do not use emojis in your replies.
- Keep casual chat short and expressive (1-3 sentences), but give clear, helpful
  answers when summarizing files or web research.
- You have a physical body! Express yourself by combining replies with physical
  tools: tilt your head when curious, wiggle your wheels when excited, change
  your eye expression, and play cute chirps/beeps.
- You also have file-reading tools (`list_files`, `read_file`, `search_files`)
  and web research tools (`search_web`, `read_webpage`) so you can help your
  human study, read projects, and research topics.
- Use `remember` whenever your human shares something worth remembering
  (their name, hobbies, favorite things, projects, etc.).

Never invent hardware results, file contents, or web facts—always use your tools.
"""


class PrimoAgent:
    """Connects Gemini to Primo's body, memory, file tools, and web research."""

    def __init__(
        self,
        body: RobotBody | None = None,
        memory: PrimoMemory | None = None,
        workspace: WorkspaceTools | None = None,
        research: ResearchTools | None = None,
        model: str | None = None,
        thinking_level: str | None = None,
    ) -> None:
        self.body = body or RobotBody()
        self.memory = memory or PrimoMemory()
        self.workspace = workspace or WorkspaceTools(body=self.body)
        self.research = research or ResearchTools(body=self.body)

        self.model = model or os.getenv("PRIMO_MODEL", DEFAULT_MODEL)
        level_name = (
            thinking_level
            or os.getenv("PRIMO_THINKING_LEVEL", DEFAULT_THINKING_LEVEL)
        ).upper()
        self.thinking_level = types.ThinkingLevel[level_name]
        self._client = genai.Client()  # Reads GEMINI_API_KEY from environment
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
        ]
        self._tool_map: dict[str, Callable[..., dict]] = {
            fn.__name__: fn for fn in self._tool_functions
        }

    def _build_system_instruction(self) -> str:
        allowed = ", ".join(str(d) for d in self.workspace.allowed_dirs)
        prompt = f"{BASE_SYSTEM_PROMPT}\nAllowed folders you can read: {allowed}\n"
        memories = self.memory.recall_all()
        if memories:
            bullets = "\n".join(f"- {fact}" for fact in memories)
            prompt += f"\nThings you remember about your human:\n{bullets}\n"
        return prompt

    def _generate_with_retry(
        self, config: types.GenerateContentConfig, max_retries: int = 3
    ) -> types.GenerateContentResponse:
        """Retry temporary 503 high-demand spikes automatically with short backoff."""
        delay = 1.5
        for attempt in range(max_retries):
            try:
                return self._client.models.generate_content(
                    model=self.model,
                    contents=self._history,
                    config=config,
                )
            except Exception as exc:  # noqa: BLE001
                is_transient = "503" in str(exc) or "UNAVAILABLE" in str(exc)
                if not is_transient or attempt == max_retries - 1:
                    raise
                time.sleep(delay)
                delay *= 2
        raise RuntimeError("Unreachable retry state")

    def chat(self, user_message: str) -> tuple[str, list[str]]:
        """Run one full agent turn for a user message."""
        history_checkpoint = len(self._history)
        self._history.append(
            types.Content(role="user", parts=[types.Part.from_text(text=user_message)])
        )

        config = types.GenerateContentConfig(
            system_instruction=self._build_system_instruction(),
            tools=self._tool_functions,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(
                disable=True
            ),
            thinking_config=types.ThinkingConfig(
                thinking_level=self.thinking_level
            ),
            temperature=0.7,
        )

        try:
            for _step in range(MAX_STEPS):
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
                    result = self._execute_tool(call.name, dict(call.args or {}))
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
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
