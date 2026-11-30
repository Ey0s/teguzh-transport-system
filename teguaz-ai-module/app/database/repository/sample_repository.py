from __future__ import annotations

from typing import Any

from app.database.repository.base import BaseDataRepository
from app.services.synthetic_data_service import SyntheticDataService


class SampleDataRepository(BaseDataRepository):
    """Development-only repository that generates synthetic training data.

    Replace this repository with your own SQLAlchemy-backed implementation when your real
    PostgreSQL models are ready.
    """

    def __init__(self, data_service: SyntheticDataService | None = None) -> None:
        self.data_service = data_service or SyntheticDataService()

    async def fetch_demand_training_data(self) -> list[dict[str, Any]]:
        frame = self.data_service.load_demand_frame()
        return frame.to_dict(orient="records")

    async def fetch_eta_training_data(self) -> list[dict[str, Any]]:
        frame = self.data_service.load_eta_frame()
        return frame.to_dict(orient="records")

