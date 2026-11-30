from __future__ import annotations

import logging
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import settings
from app.ml.common.model_loader import load_artifact
from app.schemas.forecast import TrainingResponse
from app.services.prediction_service import PredictionService
from app.services.training_service import TrainingService

logger = logging.getLogger(__name__)
router = APIRouter(tags=["models"])


def get_training_service() -> TrainingService:
    return TrainingService.from_settings()


@router.post("/models/train", response_model=TrainingResponse)
async def train_models(service: TrainingService = Depends(get_training_service)) -> TrainingResponse:
    demand_result = await service.train_demand()
    eta_result    = await service.train_eta()
    return TrainingResponse(
        message="Training completed",
        result={"demand": demand_result, "eta": eta_result},
    )


@router.post("/models/retrain", response_model=TrainingResponse)
async def retrain_models(service: TrainingService = Depends(get_training_service)) -> TrainingResponse:
    demand_result = await service.retrain_demand()
    eta_result    = await service.train_eta()
    return TrainingResponse(
        message="Retraining completed",
        result={"demand": demand_result, "eta": eta_result},
    )


@router.get("/models/status")
async def model_status() -> dict[str, object]:
    """Returns whether both model bundles are present on disk."""
    svc   = PredictionService()
    ready = svc.models_ready()
    model_dir = settings.resolved_model_store_path
    detail: dict[str, str] = {}
    for prefix in ("demand", "eta"):
        for suffix in ("_model.pkl", "_preprocessor.pkl", "_feature_columns.pkl", "_metadata.pkl"):
            fname  = f"{prefix}{suffix}"
            exists = (model_dir / fname).exists()
            detail[fname] = "present" if exists else "missing"
    return {
        "status":       "success",
        "models_ready": ready,
        "files":        detail,
    }


@router.get("/models/metrics")
async def model_metrics() -> dict[str, object]:
    """Returns the stored training metrics for both demand and ETA models."""
    model_dir = settings.resolved_model_store_path
    results: dict[str, object] = {}
    for prefix in ("demand", "eta"):
        meta_path = model_dir / f"{prefix}_metadata.pkl"
        if not meta_path.exists():
            results[prefix] = {"status": "not_trained"}
            continue
        try:
            meta = load_artifact(meta_path)
            results[prefix] = {
                "best_model":  meta.get("best_model"),
                "best_metric": meta.get("best_metric"),
                "metrics":     meta.get("metrics", {}),
                "train_rows":  meta.get("train_rows"),
                "test_rows":   meta.get("test_rows"),
            }
        except Exception as exc:
            logger.warning("Could not load %s metadata: %s", prefix, exc)
            results[prefix] = {"status": "error", "detail": str(exc)}
    return {"status": "success", "metrics": results}


# This route lives under /api/v1/models but FastAPI resolves the full path to
# /api/v1/forecast/history (the prefix is /api/v1, so the path here is just
# /forecast/history to match the documented URL).
@router.get("/forecast/history")
async def forecast_history() -> dict[str, object]:
    """Placeholder for a future prediction audit log.
    Wire this to a database table when prediction logging is implemented."""
    return {
        "status":  "success",
        "message": "Prediction history logging is not yet persisted. "
                   "Connect this endpoint to a prediction_logs table to enable audit trails.",
        "records": [],
    }
