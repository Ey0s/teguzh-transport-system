from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass
from typing import Any

import pandas as pd

from app.core.config import settings
from app.database.repository.demand_repository import DemandDataRepository
from app.database.repository.sample_demand_repository import SampleDemandRepository
from app.database.repository.sqlalchemy_demand_repository import SQLAlchemyDemandRepository
from app.ml.demand_forecasting.training.trainer import DemandModelTrainer, TrainingResult


@dataclass(frozen=True)
class DemandPipelineResult:
    source: str
    rows_used: int
    training_result: dict[str, Any]


class DemandPipelineService:
    """End-to-end demand forecasting pipeline.

    Training is offloaded to a thread pool via asyncio.to_thread so the async
    event loop is never blocked by CPU-bound scikit-learn work.
    """

    def __init__(
        self,
        repository: DemandDataRepository | None = None,
        trainer: DemandModelTrainer | None = None,
    ) -> None:
        self.repository = repository or self._resolve_repository()
        self.trainer    = trainer or DemandModelTrainer()

    def _resolve_repository(self) -> DemandDataRepository:
        if settings.enable_sample_data:
            return SampleDemandRepository()
        return SQLAlchemyDemandRepository()

    async def run(self) -> DemandPipelineResult:
        rows  = await self.repository.fetch_training_rows()
        frame = pd.DataFrame(rows)
        # Offload synchronous, CPU-bound training to the default thread-pool executor
        result: TrainingResult = await asyncio.to_thread(self.trainer.train, frame)
        return DemandPipelineResult(
            source=self.repository.__class__.__name__,
            rows_used=len(frame),
            training_result=asdict(result),
        )

    async def retrain(self) -> DemandPipelineResult:
        return await self.run()
