"""FastAPI web application entrypoint for Primo — Companion AI Agent."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from primo.config import FRONTEND_DIST_DIR, STATIC_DIR, settings
from primo.routes import router as api_router


app = FastAPI(
    title="Primo — Companion AI Agent",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.include_router(api_router)

# Serve built React + Tailwind assets when available, with legacy static fallback
if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST_DIR / "assets"), name="assets")
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def _resolve_index() -> FileResponse:
    react_index = FRONTEND_DIST_DIR / "index.html"
    if react_index.exists():
        return FileResponse(react_index)
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/")
@app.get("/chat")
@app.get("/config")
def serve_app() -> FileResponse:
    return _resolve_index()


def main() -> None:
    print(f"Primo — Companion AI Agent running at http://{settings.web_host}:{settings.web_port}")
    uvicorn.run(app, host=settings.web_host, port=settings.web_port, log_level="warning")


if __name__ == "__main__":
    main()
