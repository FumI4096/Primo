"""Terminal interface for Primo — secondary CLI communication channel."""

from __future__ import annotations

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from rich.console import Console
from rich.markup import escape
from rich.panel import Panel
from rich.text import Text

from primo.agent import PrimoAgent
from primo.body import RobotBody
from primo.memory import PrimoMemory
from primo.tools import ResearchTools, WorkspaceTools


console = Console()


def render_status(body: RobotBody, model: str) -> Panel:
    """Render Primo's companion face, active model, and live telemetry."""
    status = Text()
    status.append(f"  {body.ascii_face()}   ", style="bold yellow")
    status.append(f"Model: {model}  |  ", style="bold cyan")
    status.append(f"Mood: {body.eye_mood}  |  ", style="cyan")
    status.append(f"Pos: ({body.x_cm:.0f}, {body.y_cm:.0f}) cm  |  ", style="green")
    status.append(f"Battery: {body.battery_pct:.1f}%", style="bold white")
    return Panel(
        status,
        title="[bold yellow]PRIMO — Companion AI Agent (CLI)[/bold yellow]",
        border_style="yellow",
    )


def main() -> None:
    project_root = Path(__file__).resolve().parent.parent
    load_dotenv(project_root / ".env")

    if not os.getenv("GEMINI_API_KEY"):
        console.print(
            Panel(
                "Missing [bold]GEMINI_API_KEY[/bold]!\n\n"
                "1. Copy [cyan].env.example[/cyan] to [cyan].env[/cyan]\n"
                "2. Paste your free key from https://aistudio.google.com/apikey\n"
                "3. Run [green]python -m primo.main[/green] again.",
                title="Setup Required",
                border_style="red",
            )
        )
        sys.exit(1)

    body = RobotBody()
    memory = PrimoMemory(project_root / "primo_memory.json")
    workspace = WorkspaceTools(body=body)
    research = ResearchTools(body=body)
    agent = PrimoAgent(
        body=body,
        memory=memory,
        workspace=workspace,
        research=research,
    )

    console.clear()
    console.print(render_status(body, agent.model))
    console.print(
        "[dim]Secondary CLI Mode  |  Commands: /status, /memories, /folders, /quit[/dim]\n"
    )

    while True:
        try:
            user_input = console.input("[bold cyan]You > [/bold cyan]").strip()
        except (KeyboardInterrupt, EOFError):
            console.print("\n[yellow]Primo powers down gently... *sleepy_hum*[/yellow]")
            break

        if not user_input:
            continue
        if user_input.lower() in ("/quit", "/exit", "quit", "exit"):
            console.print("[yellow]Primo waves goodbye! *happy_chirp*[/yellow]")
            break
        if user_input.lower() == "/status":
            console.print(render_status(body, agent.model))
            continue
        if user_input.lower() == "/memories":
            facts = memory.recall_all()
            if facts:
                console.print(Panel("\n".join(f"• {f}" for f in facts), title="Primo's Memories"))
            else:
                console.print("[dim]Primo hasn't saved any memories yet.[/dim]")
            continue
        if user_input.lower() == "/folders":
            dirs = "\n".join(f"• {d}" for d in workspace.allowed_dirs)
            console.print(Panel(dirs, title="Folders Primo Can Read"))
            continue

        try:
            with console.status("[yellow]Primo is thinking...[/yellow]", spinner="dots"):
                reply, actions = agent.chat(user_input)
        except Exception as exc:  # noqa: BLE001
            console.print(f"[bold red]Error:[/bold red] {escape(str(exc))}\n")
            continue

        if actions:
            for action in actions:
                console.print(f"  [dim]{escape(action)}[/dim]")

        console.print(f"[bold yellow]Primo {escape(body.ascii_face())}:[/bold yellow] {escape(reply)}\n")


if __name__ == "__main__":
    main()
