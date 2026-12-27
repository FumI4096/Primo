from __future__ import annotations

import ipaddress
import os
import re
import socket
import subprocess
import time
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import urljoin, urlparse

import psutil
import requests
from bs4 import BeautifulSoup
from ddgs import DDGS

from primo.config import settings

if TYPE_CHECKING:
    from primo.body import RobotBody


SKIP_DIRS = {".git", ".venv", "venv", "node_modules", "__pycache__", ".idea", ".vscode"}
MAX_FILE_BYTES = 512_000  # 512 KB safety cap for text reading
SENSITIVE_EXTENSIONS = {".pem", ".key", ".p12", ".pfx", ".jks"}
SAFE_ENV_TEMPLATES = {".env.example", ".env.sample", ".env.template"}


def is_sensitive_file(path: Path) -> bool:
    """Return True if a file is likely to contain secrets or private keys."""
    name = path.name.lower()
    if name in SAFE_ENV_TEMPLATES:
        return False
    if name == ".env" or name.startswith(".env."):
        return True
    if path.suffix.lower() in SENSITIVE_EXTENSIONS:
        return True
    if name.startswith(("id_rsa", "id_ed25519", "credentials", "service-account")):
        return True
    if name in ("secrets.json", "secrets.yaml", "secrets.yml"):
        return True
    return False


def is_safe_public_url(url: str) -> tuple[bool, str]:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False, "URL must be a valid http:// or https:// address."

    host = parsed.hostname.lower().strip(".")
    if host == "localhost" or host.endswith(".local"):
        return False, "Access to local hostnames is blocked."

    try:
        ip_obj = ipaddress.ip_address(host)
        if not ip_obj.is_global:
            return False, f"Access to non-public IP address ({ip_obj}) is blocked."
        return True, ""
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        return False, f"Could not resolve hostname '{host}': {exc}"

    for info in infos:
        ip_str = info[4][0]
        ip_obj = ipaddress.ip_address(ip_str)
        if not ip_obj.is_global:
            return False, f"Access to non-public IP address ({ip_obj}) is blocked."
    return True, ""


class WorkspaceTools:
    """Safe, read-only file exploration tools scoped to allowed directories."""

    def __init__(
        self,
        allowed_dirs: list[Path | str] | None = None,
        body: RobotBody | None = None,
    ) -> None:
        raw_dirs = allowed_dirs or list(settings.allowed_dirs)
        self.allowed_dirs: list[Path] = [Path(d).resolve() for d in raw_dirs]
        self.body = body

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
        if is_sensitive_file(target):
            return {"ok": False, "error": f"Access denied: '{target.name}' is protected as a sensitive file."}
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
                if is_sensitive_file(fpath):
                    continue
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
        max_chars = max(500, min(8000, int(max_chars)))

        current_url = url
        resp: requests.Response | None = None
        for _hop in range(4):
            ok, reason = is_safe_public_url(current_url)
            if not ok:
                return {"ok": False, "error": reason}
            try:
                resp = requests.get(
                    current_url,
                    timeout=settings.api.web_timeout_sec,
                    allow_redirects=False,
                    headers={"User-Agent": "PrimoCompanionBot/1.0"},
                )
            except requests.RequestException as exc:
                return {"ok": False, "error": f"Failed to fetch URL: {exc}"}

            if resp.is_redirect or resp.is_permanent_redirect:
                location = resp.headers.get("location")
                if not location:
                    break
                current_url = urljoin(current_url, location)
                continue
            break

        if resp is None:
            return {"ok": False, "error": "Failed to fetch URL."}
        try:
            resp.raise_for_status()
        except requests.RequestException as exc:
            return {"ok": False, "error": f"Failed to fetch URL: {exc}"}

        text = extract_readable_text(resp.text)
        truncated = len(text) > max_chars
        self._log(f"Read webpage: {current_url[:60]}")
        return {
            "ok": True,
            "url": current_url,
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


class ShowcaseTools:
    """Tools that let Primo project interactive widgets onto the Holographic Showcase."""

    def __init__(self, body: RobotBody | None = None) -> None:
        self.body = body

    def _log(self, msg: str) -> None:
        if self.body is not None:
            self.body.action_log.append(msg)

    def show_timer(self, label: str, duration_seconds: int) -> dict:
        """Project a live countdown timer onto Primo's Holographic Showcase.

        Args:
            label: Short title for the timer (e.g. "Study Session", "Break Timer").
            duration_seconds: Countdown duration in seconds (clamped to 5 - 7200).
        """
        secs = max(5, min(7200, int(duration_seconds)))
        title = label.strip() or "Countdown Timer"
        self._log(f"Started timer: {title} ({secs}s)")
        return {"ok": True, "kind": "timer", "title": title, "duration_seconds": secs}

    def show_checklist(self, title: str, items: list[str]) -> dict:
        """Project an interactive checklist onto Primo's Holographic Showcase.

        Args:
            title: Checklist title (e.g. "Robotics Parts", "Study Plan").
            items: List of short checklist item strings (up to 15 items).
        """
        clean_items = [str(i).strip() for i in items if str(i).strip()][:15]
        if not clean_items:
            return {"ok": False, "error": "Checklist must contain at least one item."}
        clean_title = title.strip() or "Checklist"
        self._log(f"Projected checklist: {clean_title} ({len(clean_items)} items)")
        return {"ok": True, "kind": "checklist", "title": clean_title, "items": clean_items}

    def show_note(self, title: str, content: str) -> dict:
        """Project a formatted note or summary card onto Primo's Holographic Showcase.

        Args:
            title: Heading for the note card.
            content: Body text to display on the HUD.
        """
        clean_title = title.strip() or "HUD Note"
        clean_content = content.strip()[:2500]
        if not clean_content:
            return {"ok": False, "error": "Note content cannot be empty."}
        self._log(f"Projected HUD note: {clean_title}")
        return {"ok": True, "kind": "note", "title": clean_title, "content": clean_content}


class SystemPulseTools:
    """Read-only PC telemetry and safe Git status tools so Primo can feel your machine."""

    def __init__(
        self,
        workspace: WorkspaceTools | None = None,
        body: RobotBody | None = None,
    ) -> None:
        self.workspace = workspace
        self.body = body

    def _log(self, msg: str) -> None:
        if self.body is not None:
            self.body.action_log.append(msg)

    def read_pulse_snapshot(self, include_processes: bool = False) -> dict:
        """Fast lightweight snapshot of real PC CPU, RAM, disk, battery, and optional top apps."""
        cpu_pct = round(psutil.cpu_percent(interval=0.1), 1)
        vm = psutil.virtual_memory()
        ram_pct = round(vm.percent, 1)
        ram_used_gb = round(vm.used / (1024**3), 1)
        ram_total_gb = round(vm.total / (1024**3), 1)

        disk = psutil.disk_usage(str(Path.home().anchor or "/"))
        disk_pct = round(disk.percent, 1)
        disk_free_gb = round(disk.free / (1024**3), 1)

        batt = psutil.sensors_battery()
        pc_battery_pct = round(batt.percent, 0) if batt is not None else None
        pc_plugged_in = bool(batt.power_plugged) if batt is not None else None

        uptime_hours = round((time.time() - psutil.boot_time()) / 3600, 1)

        if cpu_pct >= 85 or ram_pct >= 88:
            status = "STRESSED"
        elif cpu_pct >= 55 or ram_pct >= 75:
            status = "BUSY"
        else:
            status = "CALM"

        data: dict = {
            "ok": True,
            "status": status,
            "cpu_pct": cpu_pct,
            "ram_pct": ram_pct,
            "ram_used_gb": ram_used_gb,
            "ram_total_gb": ram_total_gb,
            "disk_pct": disk_pct,
            "disk_free_gb": disk_free_gb,
            "pc_battery_pct": pc_battery_pct,
            "pc_plugged_in": pc_plugged_in,
            "uptime_hours": uptime_hours,
        }
        if include_processes:
            data["top_processes"] = self._collect_top_processes(6)
        return data

    @staticmethod
    def _collect_top_processes(limit: int = 6) -> list[dict]:
        limit = max(1, min(12, int(limit)))
        procs: list[dict] = []
        for proc in psutil.process_iter(["name", "memory_info"]):
            try:
                name = proc.info.get("name") or "unknown"
                mem = proc.info.get("memory_info")
                ram_mb = round((mem.rss if mem else 0) / (1024**2), 1)
                if ram_mb > 10:
                    procs.append({"name": name, "ram_mb": ram_mb})
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue

        # Aggregate duplicate process names (e.g., chrome.exe / msedge.exe)
        grouped: dict[str, float] = {}
        for item in procs:
            grouped[item["name"]] = round(grouped.get(item["name"], 0.0) + item["ram_mb"], 1)

        ranked = sorted(grouped.items(), key=lambda kv: kv[1], reverse=True)[:limit]
        return [{"name": name, "ram_mb": mb} for name, mb in ranked]

    def get_system_pulse(self) -> dict:
        """Read the user's real PC health (CPU, RAM, disk, laptop battery, and top memory apps)."""
        snapshot = self.read_pulse_snapshot(include_processes=True)
        self._log(
            f"Scanned PC pulse: CPU {snapshot['cpu_pct']}%, RAM {snapshot['ram_pct']}% ({snapshot['status']})"
        )
        return snapshot

    def get_top_processes(self, limit: int = 6) -> dict:
        """List the top memory-consuming apps running on the user's PC (names and RAM MB only)."""
        top = self._collect_top_processes(limit)
        self._log(f"Inspected top {len(top)} running apps")
        return {"ok": True, "top_processes": top}

    def check_git_status(self, directory: str = "") -> dict:
        """Run read-only `git status --short --branch` inside an approved folder.

        Args:
            directory: Folder path inside allowed directories (leave empty for default project folder).
        """
        if self.workspace is None:
            return {"ok": False, "error": "Workspace sandbox not configured."}
        target = self.workspace._resolve_allowed(directory)
        if target is None:
            return {"ok": False, "error": "Access denied: folder is outside allowed directories."}
        if not target.exists() or not target.is_dir():
            return {"ok": False, "error": f"Directory not found: {target}"}

        try:
            proc = subprocess.run(
                ["git", "status", "--short", "--branch"],
                cwd=str(target),
                capture_output=True,
                text=True,
                timeout=8,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return {"ok": False, "error": f"Git check failed: {exc}"}

        if proc.returncode != 0:
            err = (proc.stderr or "Not a git repository.").strip()
            return {"ok": False, "error": err}

        output = (proc.stdout or "").strip() or "Working tree clean."
        self._log(f"Checked git status in {target.name}")
        return {"ok": True, "directory": str(target), "status": output}

