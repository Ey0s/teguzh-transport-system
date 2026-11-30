from __future__ import annotations

import logging
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.middleware.error_handler import register_error_handlers
from app.api.routes.demand import router as demand_router
from app.api.routes.forecast import router as forecast_router
from app.api.routes.health import router as health_router
from app.api.routes.insights import router as insights_router
from app.api.routes.models import router as models_router
from app.api.routes.operational_report import router as operational_report_router
from app.api.routes.training import router as training_router
from app.api.routes.ui import router as ui_router
from app.core.config import settings
from app.core.logging import configure_logging
from app.services.prediction_service import PredictionService
from app.services.gemini_service import gemini_service

configure_logging()
logger = logging.getLogger(__name__)


# ── Lifespan ──────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    svc = PredictionService()
    if svc.models_ready():
        logger.info("✅ Trained models found — prediction endpoints are ready.")
    else:
        logger.warning(
            "⚠️  Trained models not found in '%s'. "
            "Use POST /api/v1/training/jobs to train before calling /forecast/* endpoints.",
            settings.resolved_model_store_path,
        )

    if gemini_service.is_ready():
        logger.info("✅ Gemini API key configured — AI insights endpoint is ready.")
    else:
        logger.warning(
            "⚠️  GEMINI_API_KEY is not set. AI insights will use structured fallback. "
            "Set GEMINI_API_KEY in .env to enable full Gemini-powered narratives."
        )

    yield


# ── Application factory ───────────────────────────────────────────────────────
app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Production-ready AI services for Teguzh Transport System.",
    lifespan=lifespan,
    docs_url="/docs"  if settings.environment != "production" else None,
    redoc_url="/redoc" if settings.environment != "production" else None,
)


# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


# ── Request logging middleware ────────────────────────────────────────────────
@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    request_id = str(uuid.uuid4())[:8]
    start      = time.perf_counter()
    response   = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    logger.info(
        "%s %s %s | %dms | req=%s",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
        request_id,
    )
    response.headers["X-Request-ID"] = request_id
    return response


# ── API key authentication middleware ─────────────────────────────────────────
# Protects all /api/v1/* routes except /health and the static UI.
# Set API_KEY in .env to enable. If left empty, auth is skipped (dev-only).
@app.middleware("http")
async def api_key_middleware(request: Request, call_next):
    required_key = settings.api_key
    if not required_key:
        # Auth disabled — development mode
        return await call_next(request)

    # Exempt: health check and static asset endpoints
    path = request.url.path
    if path in ("/health", "/", "/assets") or path.startswith("/assets/"):
        return await call_next(request)

    provided_key = request.headers.get("X-API-Key", "")
    if provided_key != required_key:
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"status": "fail", "message": "Invalid or missing API key."},
        )
    return await call_next(request)


# ── Routers ───────────────────────────────────────────────────────────────────
app.include_router(health_router)
app.include_router(forecast_router, prefix=settings.api_v1_prefix)
app.include_router(demand_router,   prefix=settings.api_v1_prefix)
app.include_router(models_router,   prefix=settings.api_v1_prefix)
app.include_router(training_router, prefix=settings.api_v1_prefix)
app.include_router(insights_router, prefix=settings.api_v1_prefix)
app.include_router(operational_report_router, prefix=settings.api_v1_prefix)
app.include_router(ui_router)

# ── Static assets (guard against missing directory) ───────────────────────────
_static_dir = Path(__file__).resolve().parent / "web" / "static"
if _static_dir.is_dir():
    app.mount("/assets", StaticFiles(directory=str(_static_dir)), name="assets")
else:
    logger.warning("Static assets directory not found at '%s' — /assets mount skipped.", _static_dir)

# ── Error handlers ────────────────────────────────────────────────────────────
register_error_handlers(app)
