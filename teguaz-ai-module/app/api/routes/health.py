from __future__ import annotations

import logging

from fastapi import APIRouter

from app.services.gemini_service import gemini_service
from app.services.prediction_service import PredictionService

logger = logging.getLogger(__name__)
router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check() -> dict[str, object]:
    """Returns API liveness plus model and Gemini readiness status."""
    svc          = PredictionService()
    models_ready = svc.models_ready()
    gemini_ready = gemini_service.is_ready()

    return {
        "status":         "success",
        "message":        "Teguzh AI Module is healthy.",
        "models_ready":   models_ready,
        "gemini_ready":   gemini_ready,
        "inference":      "available"  if models_ready else "unavailable — train models first",
        "insights":       "available"  if (models_ready and gemini_ready)
                          else "partial" if models_ready
                          else "unavailable",
    }
