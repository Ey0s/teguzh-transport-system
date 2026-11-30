from __future__ import annotations

from typing import Any

from app.database.repository.demand_repository import DemandDataRepository
from app.services.synthetic_data_service import SyntheticDataService


class SampleDemandRepository(DemandDataRepository):
    """Development-only demand repository that generates synthetic route history."""

    def __init__(self, data_service: SyntheticDataService | None = None) -> None:
        self.data_service = data_service or SyntheticDataService()

    async def fetch_training_rows(self) -> list[dict[str, Any]]:
        frame = self.data_service.load_demand_frame()
        return frame.to_dict(orient="records")

    async def fetch_prediction_history(self, route_id: int | None = None) -> list[dict[str, Any]]:
        rows = await self.fetch_training_rows()
        if route_id is None:
            return rows
        return [row for row in rows if int(row["route_id"]) == int(route_id)]
