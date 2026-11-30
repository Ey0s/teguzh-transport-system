from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock
from typing import Any, Literal

from uuid import uuid4

logger = logging.getLogger(__name__)

TaskType = Literal["demand", "eta"]

# Maximum number of completed/failed jobs kept in memory.
# Once the limit is exceeded, the oldest jobs are evicted (FIFO).
_MAX_JOBS = 200


@dataclass
class TrainingJob:
    job_id: str
    task_type: TaskType
    status: str
    progress: int
    message: str
    algorithms: list[str] | None
    result: dict[str, Any] | None
    error: str | None
    created_at: datetime
    updated_at: datetime


class TrainingJobStore:
    def __init__(self) -> None:
        self._jobs: dict[str, TrainingJob] = {}
        self._order: list[str] = []   # insertion order for FIFO eviction
        self._lock = Lock()

    def create(self, task_type: TaskType, algorithms: list[str] | None = None) -> TrainingJob:
        now = datetime.now(tz=timezone.utc)
        job = TrainingJob(
            job_id=str(uuid4()),
            task_type=task_type,
            status="queued",
            progress=0,
            message="Queued",
            algorithms=algorithms,
            result=None,
            error=None,
            created_at=now,
            updated_at=now,
        )
        with self._lock:
            self._jobs[job.job_id] = job
            self._order.append(job.job_id)
            self._evict_if_needed()
        return job

    def _evict_if_needed(self) -> None:
        """Evict the oldest completed/failed jobs once the store exceeds _MAX_JOBS."""
        while len(self._jobs) > _MAX_JOBS:
            oldest_id = self._order.pop(0)
            self._jobs.pop(oldest_id, None)

    def update(self, job_id: str, *, progress: int | None = None, message: str | None = None) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                logger.warning("update() called for unknown job_id %s", job_id)
                return
            if progress is not None:
                job.progress = max(0, min(100, int(progress)))
            if message is not None:
                job.message = message
            job.status     = "running"
            job.updated_at = datetime.now(tz=timezone.utc)

    def complete(self, job_id: str, result: dict[str, Any]) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return
            job.status     = "success"
            job.progress   = 100
            job.message    = "Training completed"
            job.result     = result
            job.updated_at = datetime.now(tz=timezone.utc)

    def fail(self, job_id: str, error: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return
            job.status     = "failed"
            job.message    = "Training failed"
            job.error      = error
            job.updated_at = datetime.now(tz=timezone.utc)
        logger.error("Training job %s failed: %s", job_id, error)

    def get(self, job_id: str) -> TrainingJob:
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            raise KeyError(job_id)
        return job


training_jobs = TrainingJobStore()
