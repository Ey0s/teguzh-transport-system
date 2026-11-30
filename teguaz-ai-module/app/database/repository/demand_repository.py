from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class DemandDataRepository(ABC):
    """Repository contract for demand forecasting data.

    Implement this with your own SQLAlchemy models and queries when you want live PostgreSQL
    data instead of synthetic samples.
    """

    @abstractmethod
    async def fetch_training_rows(self) -> list[dict[str, Any]]:
        """Return one row per historical route/day record used for demand model training."""
        raise NotImplementedError

    @abstractmethod
    async def fetch_prediction_history(self, route_id: int | None = None) -> list[dict[str, Any]]:
        """Return historical route demand rows for charts, monitoring, and retraining."""
        raise NotImplementedError
