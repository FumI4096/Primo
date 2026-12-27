"""Persistent JSON memory and chat history stores for Primo."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any


class PrimoMemory:
    """Stores long-term facts Primo learns about its human companion."""

    def __init__(self, path: Path | str = "primo_memory.json") -> None:
        self.path = Path(path)
        self._facts: list[dict[str, str]] = self._load()

    def _load(self) -> list[dict[str, str]]:
        if not self.path.exists():
            return []
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except (json.JSONDecodeError, OSError):
            return []

    def _save(self) -> None:
        self.path.write_text(json.dumps(self._facts, indent=2), encoding="utf-8")

    def remember(self, fact: str) -> dict:
        """Save an important fact about the user or their preferences for future chats."""
        fact = fact.strip()
        if not fact:
            return {"ok": False, "error": "Fact cannot be empty."}
        self._facts.append(
            {"fact": fact, "saved_at": datetime.now().isoformat(timespec="seconds")}
        )
        self._save()
        return {"ok": True, "saved": fact, "total_memories": len(self._facts)}

    def recall_all(self) -> list[str]:
        """Return all saved facts as plain strings."""
        return [item["fact"] for item in self._facts]

    def forget(self, keyword: str) -> dict:
        """Forget any saved memories containing the given keyword (case-insensitive)."""
        needle = keyword.lower().strip()
        before = len(self._facts)
        self._facts = [item for item in self._facts if needle not in item["fact"].lower()]
        removed = before - len(self._facts)
        if removed:
            self._save()
        return {"ok": True, "removed": removed, "total_memories": len(self._facts)}

    def delete_at(self, index: int) -> dict:
        """Delete a single saved memory by 0-based index (used by the UI memory editor)."""
        if index < 0 or index >= len(self._facts):
            return {"ok": False, "error": "Memory index out of range."}
        removed = self._facts.pop(index)
        self._save()
        return {"ok": True, "removed": removed["fact"], "total_memories": len(self._facts)}


class ChatHistoryStore:
    """Persists web UI chat messages across browser refreshes and server restarts."""

    def __init__(self, path: Path | str = "primo_history.json", max_messages: int = 80) -> None:
        self.path = Path(path)
        self.max_messages = max_messages
        self._messages: list[dict[str, Any]] = self._load()

    def _load(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except (json.JSONDecodeError, OSError):
            return []

    def _save(self) -> None:
        self.path.write_text(json.dumps(self._messages[-self.max_messages :], indent=2), encoding="utf-8")

    def list_all(self) -> list[dict[str, Any]]:
        return list(self._messages)

    def append(self, role: str, text: str, actions: list[str] | None = None) -> dict[str, Any]:
        entry = {
            "id": f"{role}-{int(datetime.now().timestamp() * 1000)}-{len(self._messages)}",
            "role": role,
            "text": text,
            "actions": list(actions or []),
            "timestamp": datetime.now().isoformat(timespec="seconds"),
        }
        self._messages.append(entry)
        if len(self._messages) > self.max_messages:
            self._messages = self._messages[-self.max_messages :]
        self._save()
        return entry

    def clear(self) -> None:
        self._messages.clear()
        self._save()
