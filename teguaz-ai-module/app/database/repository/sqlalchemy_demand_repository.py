from __future__ import annotations

from typing import Any

from app.database.repository.demand_repository import DemandDataRepository


class SQLAlchemyDemandRepository(DemandDataRepository):
    """Placeholder adapter for your future SQLAlchemy models.

    Replace the NotImplementedError methods with real queries against your existing ORM models
    when your PostgreSQL schema is ready.
    """

    async def fetch_training_rows(self) -> list[dict[str, Any]]:
        raise NotImplementedError(
            "Connect this method to your SQLAlchemy demand query when the real models are available."
        )

    async def fetch_prediction_history(self, route_id: int | None = None) -> list[dict[str, Any]]:
        raise NotImplementedError(
            "Connect this method to your SQLAlchemy demand history query when the real models are available."
        )