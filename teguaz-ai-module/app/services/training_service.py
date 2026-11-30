"""Training orchestration service.

Wires repositories → trainers → model artifacts.

Data sources
------------
ENABLE_SAMPLE_DATA=true  (default)
    Uses SampleDemandRepository / SampleDataRepository, which delegate to
    SyntheticDataService — the 20-route Ethiopian intercity simulator.

ENABLE_SAMPLE_DATA=false
    Uses SQLAlchemyDemandRepository against the live PostgreSQL database
    populated by the teguaz-TS Node.js backend.  The DB must contain trips,
    schedules, routes, and bookings tables.  DATABASE_URL must be set.

Both paths produce identically shaped DataFrames because both the synthetic
generator and the SQLAlchemy repository are expected to return the same
column set (route_id, trip_date / departure_time, tickets_sold /
remaining_minutes, etc.).
"""
from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from dataclasses import asdict
from typing import Any

import pandas as pd

from app.core.config import settings
from app.database.repository.demand_repository import DemandDataRepository
from app.database.repository.sample_demand_repository import SampleDemandRepository
from app.database.repository.sample_repository import SampleDataRepository
from app.database.repository.sqlalchemy_demand_repository import SQLAlchemyDemandRepository
from app.ml.demand_forecasting.training.trainer import DemandModelTrainer
from app.ml.eta_prediction.training.trainer import ETAModelTrainer
from app.services.synthetic_data_service import SyntheticDataService

logger = logging.getLogger(__name__)
ProgressCallback = Callable[[int, str], None]


class TrainingService:

    def __init__(
        self,
        demand_repository: DemandDataRepository | None = None,
        eta_repository:    SampleDataRepository  | None = None,
        data_service:      SyntheticDataService  | None = None,
    ) -> None:
        self.data_service      = data_service or SyntheticDataService()
        self.demand_repository = demand_repository or self._make_demand_repo()
        self.eta_repository    = eta_repository    or SampleDataRepository(
            data_service=self.data_service
        )
        self.demand_trainer = DemandModelTrainer()
        self.eta_trainer    = ETAModelTrainer()

    # ── Synthetic data management ─────────────────────────────────────────────

    def ensure_synthetic_datasets(self, force: bool = False) -> dict[str, Any]:
        bundles = self.data_service.ensure_all(force=force)
        return {key: asdict(value) for key, value in bundles.items()}

    # ── Training entry points ─────────────────────────────────────────────────

    async def train_demand(
        self,
        algorithms: list[str] | None = None,
        progress_callback: ProgressCallback | None = None,
    ) -> dict[str, Any]:
        logger.info("Fetching demand training data …")
        raw = await self.demand_repository.fetch_training_rows()
        if not raw:
            raise RuntimeError(
                "Demand repository returned 0 rows. "
                "Run POST /api/v1/data/generate to create synthetic data, or check your DB."
            )
        frame = pd.DataFrame(raw)
        logger.info("Demand training data: %d rows, %d columns", len(frame), len(frame.columns))

        result = await asyncio.to_thread(
            self.demand_trainer.train, frame, algorithms, progress_callback
        )
        return asdict(result)

    async def retrain_demand(
        self,
        algorithms: list[str] | None = None,
        progress_callback: ProgressCallback | None = None,
    ) -> dict[str, Any]:
        return await self.train_demand(algorithms=algorithms, progress_callback=progress_callback)

    async def train_eta(
        self,
        algorithms: list[str] | None = None,
        progress_callback: ProgressCallback | None = None,
    ) -> dict[str, Any]:
        logger.info("Fetching ETA training data …")
        raw = await self.eta_repository.fetch_eta_training_data()
        if not raw:
            raise RuntimeError(
                "ETA repository returned 0 rows. "
                "Run POST /api/v1/data/generate to create synthetic data, or check your DB."
            )
        frame = pd.DataFrame(raw)
        logger.info("ETA training data: %d rows, %d columns", len(frame), len(frame.columns))

        result = await asyncio.to_thread(
            self.eta_trainer.train, frame, algorithms, progress_callback
        )
        return asdict(result)

    # ── Factory ───────────────────────────────────────────────────────────────

    @classmethod
    def from_settings(cls) -> "TrainingService":
        return cls(
            demand_repository=cls._make_demand_repo(),
            eta_repository=SampleDataRepository(),
        )

    @staticmethod
    def _make_demand_repo() -> DemandDataRepository:
        if settings.enable_sample_data:
            return SampleDemandRepository()
        if not settings.database_url:
            raise RuntimeError(
                "ENABLE_SAMPLE_DATA=false requires DATABASE_URL to be set in the environment."
            )
        return SQLAlchemyDemandRepository()
