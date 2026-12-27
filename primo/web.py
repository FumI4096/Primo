"""FastAPI web application entrypoint for Primo — Companion AI Agent."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from primo.config import STATIC_DIR, settings
from primo.routes import router as api_router


app = FastAPI(
    title="Primo — Companion AI Agent",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.include_router(api_router)


@app.get("/")
def serve_app() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/chat")
def redirect_legacy_chat() -> RedirectResponse:
    return RedirectResponse(url="/", status_code=302)


def main() -> None:
    print(f"Primo — Companion AI Agent running at http://{settings.web_host}:{settings.web_port}")
    uvicorn.run(app, host=settings.web_host, port=settings.web_port, log_level="warning")


if __name__ == "__main__":
    main()
