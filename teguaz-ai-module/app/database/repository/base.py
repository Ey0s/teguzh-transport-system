from abc import ABC, abstractmethod
from typing import Any


class BaseDataRepository(ABC):
    """Repository contract for plugging in your real SQLAlchemy models later."""

    @abstractmethod
    async def fetch_demand_training_data(self) -> list[dict[str, Any]]:
        """Return route demand training rows from your database."""
        raise NotImplementedError

    @abstractmethod
    async def fetch_eta_training_data(self) -> list[dict[str, Any]]:
        """Return trip telemetry rows for ETA training from your database."""
        raise NotImplementedError
