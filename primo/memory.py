"""Persistent JSON memory and chat history stores for Primo."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any


VALID_CATEGORIES = ("general", "personal", "projects", "study", "preferences")


def _normalize_tokens(text: str) -> set[str]:
    cleaned = "".join(ch.lower() if ch.isalnum() or ch.isspace() else " " for ch in text)
    return {tok for tok in cleaned.split() if tok}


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
            if not isinstance(data, list):
                return []
            normalized: list[dict[str, str]] = []
            for item in data:
                if isinstance(item, dict) and item.get("fact"):
                    cat = str(item.get("category", "general")).lower().strip()
                    if cat not in VALID_CATEGORIES:
                        cat = "general"
                    normalized.append(
                        {
                            "fact": str(item["fact"]).strip(),
                            "category": cat,
                            "saved_at": str(item.get("saved_at", "")),
                        }
                    )
            return normalized
        except (json.JSONDecodeError, OSError):
            return []

    def _save(self) -> None:
        self.path.write_text(json.dumps(self._facts, indent=2), encoding="utf-8")

    def _find_duplicate_index(self, fact: str) -> int | None:
        needle_lower = fact.lower()
        needle_tokens = _normalize_tokens(fact)
        for idx, item in enumerate(self._facts):
            existing = item["fact"]
            if existing.lower() == needle_lower:
                return idx
            existing_tokens = _normalize_tokens(existing)
            if len(needle_tokens) >= 3 and len(existing_tokens) >= 3:
                overlap = len(needle_tokens & existing_tokens) / max(
                    len(needle_tokens), len(existing_tokens)
                )
                if overlap >= 0.85:
                    return idx
        return None

    def remember(self, fact: str, category: str = "general") -> dict:
        """Save an important fact about the user for future chats, avoiding duplicates.

        Args:
            fact: Concise fact to remember (e.g. "User is a BSIT student building Primo").
            category: One of "general", "personal", "projects", "study", or "preferences".
        """
        fact = " ".join(fact.strip().split())
        if not fact:
            return {"ok": False, "error": "Fact cannot be empty."}
        cat = category.lower().strip()
        if cat not in VALID_CATEGORIES:
            cat = "general"

        dup_idx = self._find_duplicate_index(fact)
        now_iso = datetime.now().isoformat(timespec="seconds")
        if dup_idx is not None:
            self._facts[dup_idx] = {"fact": fact, "category": cat, "saved_at": now_iso}
            self._save()
            return {
                "ok": True,
                "saved": fact,
                "category": cat,
                "deduplicated": True,
                "total_memories": len(self._facts),
            }

        self._facts.append({"fact": fact, "category": cat, "saved_at": now_iso})
        self._save()
        return {
            "ok": True,
            "saved": fact,
            "category": cat,
            "deduplicated": False,
            "total_memories": len(self._facts),
        }

    def recall_items(self) -> list[dict[str, str]]:
        """Return all saved memories with their category and timestamp."""
        return [dict(item) for item in self._facts]

    def recall_all(self) -> list[str]:
        """Return all saved facts formatted with their category tag."""
        return [
            f"[{item.get('category', 'general')}] {item['fact']}"
            if item.get("category", "general") != "general"
            else item["fact"]
            for item in self._facts
        ]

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
