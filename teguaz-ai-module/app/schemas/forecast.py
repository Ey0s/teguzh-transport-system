from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class DemandForecastRequest(BaseModel):
    trip_date: str = Field(..., description="ISO date string YYYY-MM-DD")
    route_id: int = Field(..., ge=1)
    previous_demand: float | None = Field(default=None, ge=0)
    capacity: float | None = Field(default=None, ge=1)
    temperature: float | None = Field(default=None, ge=-20, le=60)
    is_holiday: int | None = Field(default=None, ge=0, le=1)

    @field_validator("trip_date")
    @classmethod
    def _validate_date(cls, v: str) -> str:
        import datetime
        try:
            datetime.date.fromisoformat(v)
        except ValueError as exc:
            raise ValueError("trip_date must be a valid ISO date (YYYY-MM-DD)") from exc
        return v


class ETAForecastRequest(BaseModel):
    departure_time: str = Field(..., description="ISO datetime string")
    route_id: int = Field(..., ge=1)
    trip_id: int | None = None
    planned_duration_minutes: float | None = Field(default=None, ge=1)
    traffic_index: float | None = Field(default=None, ge=0, le=1)
    weather_index: float | None = Field(default=None, ge=0, le=1)
    distance_km: float | None = Field(default=None, ge=0.1)
    is_holiday: int | None = Field(default=None, ge=0, le=1)

    @field_validator("departure_time")
    @classmethod
    def _validate_datetime(cls, v: str) -> str:
        import pandas as pd
        dt = pd.to_datetime(v, errors="coerce")
        if pd.isna(dt):
            raise ValueError("departure_time must be a valid ISO datetime string")
        return v


class PredictionDetail(BaseModel):
    """Typed inner response for a single prediction row."""
    model_config = {"extra": "allow"}  # allow any keys from either demand or ETA


class ForecastResponse(BaseModel):
    status: Literal["success"] = "success"
    model_name: str
    predictions: list[dict[str, Any]]


class TrainingResponse(BaseModel):
    status: Literal["success"] = "success"
    message: str
    result: dict[str, Any]
