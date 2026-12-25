# Primo — Companion AI Agent 🤖

A personal **Companion AI Agent** built in Python with the Gemini API (`google-genai`).

### Features
- **Primary Web Interface** (`/` Home Page + `/chat` Interactive Dashboard) with animated companion eyes, live 2D room radar, telemetry, and saved memories.
- **Secondary Command Line Interface (CLI)** for talking to Primo directly from your terminal.
- **Simulated Companion Body** (wheels, head pan/tilt servos, expressions, chirps, boundary reflex)—ready to swap onto real Raspberry Pi hardware later.
- **Sandboxed File Explorer** (`list_files`, `read_file`, `search_files`) locked to folders you approve via `PRIMO_ALLOWED_DIRS`.
- **Free Web Research** (`search_web`, `read_webpage`) and **Persistent Memory** (`primo_memory.json`).

### Project Structure

- `primo/body.py` — Simulated companion hardware (swap this file for real GPIO/servos later)
- `primo/memory.py` — Persistent JSON memory
- `primo/tools.py` — Sandboxed file tools & free web research
- `primo/agent.py` — Gemini AI agent loop + automatic 503 retry
- `primo/web.py` — FastAPI web server (`/` Home Page, `/chat` Dashboard, `/api/*`)
- `primo/static/` — Modular web assets (`home.html`, `chat.html`, `styles.css`, `chat.js`)
- `primo/main.py` — Secondary CLI chat interface

### Run Primo (Windows PowerShell)

#### 1. Primary: Web App (Home Page + Dashboard)
```powershell
.\.venv\Scripts\python.exe -m primo.web
```
Open **http://127.0.0.1:8000** in your browser. *(Runs on localhost only by default—do not expose to the public internet without adding authentication.)*

#### 2. Secondary: Command Line (CLI)
```powershell
.\.venv\Scripts\python.exe -m primo.main
```
