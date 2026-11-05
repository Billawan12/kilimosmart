"""KilimoSmart API. Telemetry in this project is SIMULATED (see docs)."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.security.headers import SecurityHeadersMiddleware
from app.security.rate_limit import SlidingWindowLimiter
from app.errors import FieldError, ValidationFailed, friendly
from app.database import connect, init_schema
from app.routers import admin, advisory, assistant, auth, buyer_requests, broadcasts, buyer_watches, farmers, fieldwork, inquiries, insights, lots, reviews, sms_inbound, listings, monitoring, nodes, reference, reports, rules, stages, telemetry
from app.services import audit_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Adds any table a newer version needs to an older database when the server starts. Safe to repeat.
    c = connect()
    try:
        init_schema(c)
    finally:
        c.close()
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        lifespan=lifespan,
        title="KilimoSmart API",
        version="0.1.0",
        description="SMS-first advisory and cooperative market aggregation. Simulated telemetry.",
    )
    cfg = get_settings()
    audit_db.install()

    window = cfg.login_window_minutes * 60
    # One set of counters per app instance, so every test (and every server process) starts clean.
    app.state.login_account_limiter = SlidingWindowLimiter(cfg.login_max_failures, window)
    app.state.login_ip_limiter = SlidingWindowLimiter(cfg.login_ip_max_failures, window)
    app.state.register_limiter = SlidingWindowLimiter(cfg.register_max_per_hour, 3600)
    app.state.ingest_reject_limiter = SlidingWindowLimiter(cfg.ingest_reject_max_per_minute, 60)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(get_settings().cors_origins),
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/api/v1/health", tags=["system"])
    def health() -> dict:
        return {"status": "ok"}

    @app.exception_handler(RequestValidationError)
    async def on_validation_error(request: Request, exc: RequestValidationError):
        fields: dict[str, str] = {}
        for err in exc.errors():
            loc = [str(x) for x in err.get("loc", ()) if x not in ("body", "query", "path")]
            fields.setdefault(loc[-1] if loc else "_form", friendly(err))
        return JSONResponse(status_code=422, content={"detail": "Check the details you entered.", "fields": fields})

    @app.exception_handler(FieldError)
    async def on_field_error(request: Request, exc: FieldError):
        return JSONResponse(status_code=422, content={"detail": "Check the details you entered.", "fields": {exc.field: exc.message}})

    @app.exception_handler(ValidationFailed)
    async def on_validation_failed(request: Request, exc: ValidationFailed):
        return JSONResponse(status_code=422, content={"detail": "Check the details you entered.", "fields": exc.fields})

    for r in (telemetry.router, auth.router, admin.router, farmers.router, nodes.router, listings.router, rules.router,
              monitoring.sms_router, monitoring.rejections_router, monitoring.overview_router, reference.router, reports.router, inquiries.router, advisory.router, assistant.router, buyer_requests.router, buyer_watches.router, sms_inbound.router,
              stages.router, fieldwork.router, insights.router, reviews.router, lots.router, broadcasts.router):
        app.include_router(r)
    return app


app = create_app()
