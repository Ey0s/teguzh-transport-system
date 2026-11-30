from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


TaskType = Literal["demand", "eta"]


class TrainingJobRequest(BaseModel):
    task_type: TaskType = Field(..., description="Which prediction problem to train")
    algorithms: list[str] | None = Field(default=None, description="Algorithms to train in this run")
    force_regenerate_data: bool = Field(default=False, description="Regenerate synthetic CSVs before training")


class DataGenerationRequest(BaseModel):
    force: bool = Field(default=False, description="Regenerate the synthetic CSV datasets even if they already exist")


class TrainingJobCreateResponse(BaseModel):
    status: Literal["success"] = "success"
    message: str
    job_id: str
    task_type: TaskType


class TrainingJobStatusResponse(BaseModel):
    status: Literal["success", "running", "failed", "queued"]
    job_id: str
    task_type: TaskType
    progress: int
    message: str
    algorithms: list[str] | None = None
    result: dict[str, Any] | None = None
    error: str | None = None
    created_at: datetime
    updated_at: datetime


class ModelSelectionRequest(BaseModel):
    task_type: TaskType
    algorithm: str


class DatasetGenerationResponse(BaseModel):
    status: Literal["success"] = "success"
    message: str
    datasets: dict[str, Any]