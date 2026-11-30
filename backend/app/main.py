import logging
import os
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path

import httpx

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .config import IST, enabled
from .confirmation import ConfirmationError, Confirmations
from .db import connect, migrate_followups, migrate_visit_activities
from .providers.limits import CloudError, CloudLimits, error_response
from .providers.tts_cache import TtsCache
from .providers.sarvam_health import SarvamHealth
from .routes import care, beneficiaries, followups, health, interpret, stt, tts, visits, workspace_summary
from .seed import seed

SCHEMA = Path(__file__).with_name("schema.sql")
LOG = logging.getLogger("uvicorn.error")
# Outbound HTTP logs must never include signed Batch storage URLs.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


def create_app(data_dir: str | Path | None = None, seed_today: date | None = None) -> FastAPI:
    directory = Path(data_dir if data_dir is not None else os.getenv("DATA_DIR", "./data"))
    db_path = directory / "namkural.db"

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        directory.mkdir(parents=True, exist_ok=True)
        schema = SCHEMA.read_text(encoding="utf-8")
        with connect(db_path) as conn:
            migrate_visit_activities(conn, schema)
            conn.execute("PRAGMA journal_mode=WAL")
            conn.executescript(
                "BEGIN IMMEDIATE;\n"
                + ("DROP TABLE IF EXISTS followups; DROP TABLE IF EXISTS referrals; DROP TABLE IF EXISTS visits; "
                   "DROP TABLE IF EXISTS beneficiaries;\n" if enabled("RESEED_ON_START") else "")
                + schema
            )
            migrate_followups(conn)
            seed(conn, seed_today or datetime.now(IST).date())
        async with httpx.AsyncClient(trust_env=False) as outbound:
            application.state.outbound_client = outbound
            yield

    application = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    application.state.db_path = db_path
    application.state.cloud_limits = CloudLimits()
    application.state.sarvam_health = SarvamHealth()
    application.state.confirmations = Confirmations()
    application.state.tts_cache = TtsCache(directory / "tts_cache")

    @application.exception_handler(ConfirmationError)
    async def handle_confirmation_error(_request: Request, error: ConfirmationError):
        return JSONResponse({"error": {"code": error.code}}, status_code=409)

    @application.exception_handler(CloudError)
    async def handle_cloud_error(_request: Request, error: CloudError):
        return error_response(error)

    @application.middleware("http")
    async def log_request(request: Request, call_next):
        try:
            response = await call_next(request)
        except Exception:
            LOG.info("%s %s %d", request.method, request.url.path, 500)
            return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})
        LOG.info("%s %s %d", request.method, request.url.path, response.status_code)
        return response

    @application.exception_handler(RequestValidationError)
    async def handle_request_validation(request: Request, error: RequestValidationError):
        details = error.errors()
        if request.method == "POST" and request.url.path == "/api/visits":
            missing = []
            invalid = {}
            for item in details:
                field = ".".join(str(part) for part in item["loc"][1:]) or "body"
                if item["type"] == "missing":
                    missing.append(field)
                else:
                    invalid[field] = "invalid_format"
            return visits.validation_error(missing, invalid)
        return JSONResponse(
            status_code=422,
            content={"detail": [{"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in details]},
        )

    for module in (health, beneficiaries, interpret, visits, followups, stt, tts, care, workspace_summary):
        application.include_router(module.router, prefix="/api")

    if Path("static").is_dir():
        application.mount("/", StaticFiles(directory="static", html=True), name="frontend")

    return application


app = create_app()
