"""KilimoSmart API. Telemetry in this project is SIMULATED (see docs)."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import admin, auth


def create_app() -> FastAPI:
    app = FastAPI(
        title="KilimoSmart API",
        version="0.1.0",
        description="SMS-first advisory and cooperative market aggregation. Simulated telemetry.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(get_settings().cors_origins),
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/api/v1/health", tags=["system"])
    def health() -> dict:
        return {"status": "ok"}

    app.include_router(auth.router)
    app.include_router(admin.router)
    return app


app = create_app()
