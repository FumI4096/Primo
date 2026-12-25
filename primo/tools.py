"""File-reading and web-research tools for Primo.

File access is strictly sandboxed to `allowed_dirs` (configured via
`PRIMO_ALLOWED_DIRS` in `.env`) so Primo can read your projects and notes
without ever touching unrelated system files.
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import TYPE_CHECKING

import requests
from bs4 import BeautifulSoup
from ddgs import DDGS

if TYPE_CHECKING:
    from primo.body import RobotBody


SKIP_DIRS = {".git", ".venv", "venv", "node_modules", "__pycache__", ".idea", ".vscode"}
MAX_FILE_BYTES = 512_000  # 512 KB safety cap for text reading


class WorkspaceTools:
    """Safe, read-only file exploration tools scoped to allowed directories."""

    def __init__(
        self,
        allowed_dirs: list[Path | str] | None = None,
        body: RobotBody | None = None,
    ) -> None:
        raw_dirs = allowed_dirs or self._dirs_from_env()
        self.allowed_dirs: list[Path] = [Path(d).resolve() for d in raw_dirs]
        self.body = body

    @staticmethod
    def _dirs_from_env() -> list[Path]:
        env_val = os.getenv("PRIMO_ALLOWED_DIRS", "").strip()
        if env_val:
            parts = [p.strip() for p in env_val.split(";") if p.strip()]
            return [Path(p) for p in parts]
        # Default: allow Primo's own project folder and its parent Projects folder.
        project_root = Path(__file__).resolve().parent.parent
        return [project_root, project_root.parent]

    def _log(self, msg: str) -> None:
        if self.body is not None:
            self.body.action_log.append(msg)

    def _resolve_allowed(self, raw_path: str) -> Path | None:
        """Resolve a user/model path and ensure it stays inside `allowed_dirs`."""
        if not raw_path or raw_path.strip() in (".", ""):
            return self.allowed_dirs[0]

        candidate = Path(raw_path)
        if not candidate.is_absolute():
            candidate = self.allowed_dirs[0] / candidate
        resolved = candidate.resolve()

        for root in self.allowed_dirs:
            try:
                resolved.relative_to(root)
                return resolved
            except ValueError:
                continue
        return None

    def list_files(self, directory: str = "", pattern: str = "*") -> dict:
        """List files and folders inside an allowed directory.

        Args:
            directory: Folder path (relative to the default allowed folder, or an allowed absolute path). Leave empty to list the default folder.
            pattern: Optional glob filter such as "*.py", "*.md", or "*".
        """
        target = self._resolve_allowed(directory)
        if target is None:
            allowed_str = ", ".join(str(d) for d in self.allowed_dirs)
            return {"ok": False, "error": f"Access denied. Allowed folders: {allowed_str}"}
        if not target.exists() or not target.is_dir():
            return {"ok": False, "error": f"Directory not found: {target}"}

        entries: list[str] = []
        for item in sorted(target.glob(pattern)):
            if item.name in SKIP_DIRS:
                continue
            label = f"{item.name}/" if item.is_dir() else item.name
            entries.append(label)
            if len(entries) >= 80:
                break

        self._log(f"Listed {len(entries)} item(s) in {target.name}")
        return {
            "ok": True,
            "directory": str(target),
            "entries": entries,
            "truncated": len(entries) >= 80,
        }

    def read_file(self, path: str, start_line: int = 1, max_lines: int = 120) -> dict:
        """Read lines from a text file inside an allowed directory.

        Args:
            path: File path (relative to default allowed folder, or an allowed absolute path).
            start_line: 1-based line number to start reading from.
            max_lines: Maximum number of lines to return (clamped to 1 - 250).
        """
        target = self._resolve_allowed(path)
        if target is None:
            allowed_str = ", ".join(str(d) for d in self.allowed_dirs)
            return {"ok": False, "error": f"Access denied. Allowed folders: {allowed_str}"}
        if not target.exists() or not target.is_file():
            return {"ok": False, "error": f"File not found: {target}"}
        if target.stat().st_size > MAX_FILE_BYTES:
            return {
                "ok": False,
                "error": f"File is larger than {MAX_FILE_BYTES // 1024} KB; please search it instead.",
            }

        start_line = max(1, int(start_line))
        max_lines = max(1, min(250, int(max_lines)))

        try:
            lines = target.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as exc:
            return {"ok": False, "error": f"Could not read file: {exc}"}

        slice_lines = lines[start_line - 1 : start_line - 1 + max_lines]
        numbered = "\n".join(
            f"{i}: {line}" for i, line in enumerate(slice_lines, start=start_line)
        )
        self._log(f"Read {target.name} (lines {start_line}-{start_line + len(slice_lines) - 1})")
        return {
            "ok": True,
            "path": str(target),
            "total_lines": len(lines),
            "start_line": start_line,
            "content": numbered,
            "has_more": (start_line - 1 + max_lines) < len(lines),
        }

    def search_files(self, query: str, directory: str = "") -> dict:
        """Search for a keyword across text files inside an allowed directory.

        Args:
            query: Case-insensitive text to search for.
            directory: Optional folder path to search within.
        """
        needle = query.strip().lower()
        if not needle:
            return {"ok": False, "error": "Query cannot be empty."}

        target = self._resolve_allowed(directory)
        if target is None:
            allowed_str = ", ".join(str(d) for d in self.allowed_dirs)
            return {"ok": False, "error": f"Access denied. Allowed folders: {allowed_str}"}
        if not target.exists() or not target.is_dir():
            return {"ok": False, "error": f"Directory not found: {target}"}

        matches: list[dict[str, object]] = []
        for root_str, dirs, files in os.walk(target):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for fname in files:
                fpath = Path(root_str) / fname
                try:
                    if fpath.stat().st_size > MAX_FILE_BYTES:
                        continue
                    text = fpath.read_text(encoding="utf-8", errors="ignore")
                except OSError:
                    continue

                for line_no, line in enumerate(text.splitlines(), start=1):
                    if needle in line.lower():
                        matches.append(
                            {
                                "file": str(fpath.relative_to(target)),
                                "line": line_no,
                                "snippet": line.strip()[:160],
                            }
                        )
                        if len(matches) >= 20:
                            self._log(f"Searched '{query}' in {target.name} (20+ matches)")
                            return {"ok": True, "matches": matches, "truncated": True}

        self._log(f"Searched '{query}' in {target.name} ({len(matches)} match(es))")
        return {"ok": True, "matches": matches, "truncated": False}


class ResearchTools:
    """Free web search and webpage reading tools (no extra API key required)."""

    def __init__(self, body: RobotBody | None = None) -> None:
        self.body = body

    def _log(self, msg: str) -> None:
        if self.body is not None:
            self.body.action_log.append(msg)

    def search_web(self, query: str, max_results: int = 5) -> dict:
        """Search the web using DuckDuckGo and return titles, URLs, and snippets.

        Args:
            query: Search query string.
            max_results: Number of results to return (clamped to 1 - 8).
        """
        query = query.strip()
        if not query:
            return {"ok": False, "error": "Query cannot be empty."}
        max_results = max(1, min(8, int(max_results)))

        try:
            with DDGS() as ddgs:
                raw = list(ddgs.text(query, max_results=max_results))
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": f"Web search failed: {exc}"}

        results = [
            {
                "title": item.get("title", ""),
                "url": item.get("href", ""),
                "snippet": item.get("body", ""),
            }
            for item in raw
        ]
        self._log(f"Searched web for '{query}' ({len(results)} result(s))")
        return {"ok": True, "query": query, "results": results}

    def read_webpage(self, url: str, max_chars: int = 4000) -> dict:
        """Fetch a webpage and extract its main readable text.

        Args:
            url: Full http:// or https:// URL to fetch.
            max_chars: Maximum characters of extracted text to return (clamped to 500 - 8000).
        """
        url = url.strip()
        if not (url.startswith("http://") or url.startswith("https://")):
            return {"ok": False, "error": "URL must start with http:// or https://"}
        max_chars = max(500, min(8000, int(max_chars)))

        try:
            resp = requests.get(
                url,
                timeout=12,
                headers={"User-Agent": "PrimoCompanionBot/1.0"},
            )
            resp.raise_for_status()
        except requests.RequestException as exc:
            return {"ok": False, "error": f"Failed to fetch URL: {exc}"}

        text = extract_readable_text(resp.text)
        truncated = len(text) > max_chars
        self._log(f"Read webpage: {url[:60]}")
        return {
            "ok": True,
            "url": url,
            "content": text[:max_chars],
            "truncated": truncated,
        }


def extract_readable_text(html: str) -> str:
    """Strip scripts/styles/navigation from HTML and return clean readable text."""
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "header", "footer", "nav"]):
        tag.decompose()
    raw = soup.get_text(separator="\n")
    lines = [re.sub(r"\s+", " ", line).strip() for line in raw.splitlines()]
    return "\n".join(line for line in lines if line)
