"""KilimoSmart API. Telemetry in this project is SIMULATED (see docs)."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.errors import FieldError, ValidationFailed, friendly
from app.routers import admin, auth, farmers, listings, monitoring, nodes, reference, rules, telemetry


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
              monitoring.sms_router, monitoring.rejections_router, monitoring.overview_router, reference.router):
        app.include_router(r)
    return app


app = create_app()
