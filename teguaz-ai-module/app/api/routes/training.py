from __future__ import annotations

import logging
import traceback

from fastapi import APIRouter, BackgroundTasks, HTTPException

from app.schemas.training import (
    DataGenerationRequest,
    DatasetGenerationResponse,
    ModelSelectionRequest,
    TrainingJobCreateResponse,
    TrainingJobRequest,
    TrainingJobStatusResponse,
)
from app.services.model_registry_service import ModelRegistryService
from app.services.training_job_service import training_jobs
from app.services.training_service import TrainingService
from app.ml.demand_forecasting.training.trainer import DemandModelTrainer
from app.ml.eta_prediction.training.trainer import ETAModelTrainer

logger = logging.getLogger(__name__)
router = APIRouter(tags=["training"])


@router.get("/training/algorithms")
async def list_algorithms() -> dict[str, list[str]]:
    return {
        "demand": DemandModelTrainer.supported_algorithms(),
        "eta":    ETAModelTrainer.supported_algorithms(),
    }


@router.post("/data/generate", response_model=DatasetGenerationResponse)
async def generate_data(payload: DataGenerationRequest) -> DatasetGenerationResponse:
    service  = TrainingService.from_settings()
    datasets = service.ensure_synthetic_datasets(force=payload.force)
    return DatasetGenerationResponse(
        message="Synthetic datasets generated successfully.",
        datasets=datasets,
    )


async def _run_training_job(job_id: str, request: TrainingJobRequest) -> None:
    """Background task — runs the actual training and updates job store."""
    service = TrainingService.from_settings()
    training_jobs.update(job_id, progress=5, message="Ensuring synthetic datasets")
    service.ensure_synthetic_datasets(force=request.force_regenerate_data)

    def progress_callback(progress: int, message: str) -> None:
        training_jobs.update(job_id, progress=progress, message=message)

    try:
        training_jobs.update(job_id, progress=10, message="Loading training data")
        if request.task_type == "demand":
            result = await service.train_demand(
                algorithms=request.algorithms,
                progress_callback=progress_callback,
            )
        else:
            result = await service.train_eta(
                algorithms=request.algorithms,
                progress_callback=progress_callback,
            )
        training_jobs.complete(job_id, result)
    except Exception as exc:
        tb = traceback.format_exc()
        logger.error("Training job %s failed:\n%s", job_id, tb)
        training_jobs.fail(job_id, str(exc))


@router.post("/training/jobs", response_model=TrainingJobCreateResponse)
async def create_training_job(
    payload: TrainingJobRequest,
    background_tasks: BackgroundTasks,
) -> TrainingJobCreateResponse:
    """Create a training job and run it as a FastAPI background task.

    Using BackgroundTasks (instead of bare asyncio.create_task) ensures the
    task is properly tracked by the framework and survives across request
    lifetimes.
    """
    job = training_jobs.create(payload.task_type, algorithms=payload.algorithms)
    background_tasks.add_task(_run_training_job, job.job_id, payload)
    return TrainingJobCreateResponse(
        message="Training job created.",
        job_id=job.job_id,
        task_type=payload.task_type,
    )


@router.get("/training/jobs/{job_id}", response_model=TrainingJobStatusResponse)
async def get_training_job(job_id: str) -> TrainingJobStatusResponse:
    try:
        job = training_jobs.get(job_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Training job not found") from exc

    return TrainingJobStatusResponse(
        status=job.status,   # expose actual status: queued / running / success / failed
        job_id=job.job_id,
        task_type=job.task_type,
        progress=job.progress,
        message=job.message,
        algorithms=job.algorithms,
        result=job.result,
        error=job.error,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


@router.post("/training/jobs/{job_id}/select")
async def select_model(job_id: str, payload: ModelSelectionRequest) -> dict[str, object]:
    try:
        job = training_jobs.get(job_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Training job not found") from exc

    if job.status != "success":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot select a model from a job with status '{job.status}'. Job must be 'success'."
        )
    if job.result is None:
        raise HTTPException(status_code=400, detail="Training job has no result to select from.")

    registry  = ModelRegistryService()
    selection = registry.select_model(payload.task_type, payload.algorithm)
    return {
        "status":    "success",
        "message":   "Selected model saved for future predictions.",
        "job_id":    job_id,
        "selection": selection,
    }
