"""Pydantic schemas for the /api/v1/insights endpoint."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


class InsightRequest(BaseModel):
    """Input to the insights endpoint.

    The caller provides the same fields they would send to the demand forecast
    and ETA endpoints.  All fields that match the child request schemas are
    forwarded directly — no values are invented.
    """

    # ── Shared ─────────────────────────────────────────────────────────────
    route_id: int = Field(..., ge=1, description="Route identifier")

    # ── Demand forecast inputs ──────────────────────────────────────────────
    trip_date:       str | None  = Field(default=None, description="YYYY-MM-DD")
    previous_demand: float | None = Field(default=None, ge=0)
    capacity:        float | None = Field(default=None, ge=1,
                                          description="Bus seat capacity for this route")
    temperature:     float | None = Field(default=None, ge=-20, le=60)
    is_holiday:      int | None   = Field(default=None, ge=0, le=1)

    # ── ETA prediction inputs ───────────────────────────────────────────────
    departure_time:           str   | None = Field(default=None,
                                                    description="ISO datetime")
    planned_duration_minutes: float | None = Field(default=None, ge=1)
    traffic_index:            float | None = Field(default=None, ge=0, le=1)
    weather_index:            float | None = Field(default=None, ge=0, le=1)
    distance_km:              float | None = Field(default=None, ge=0.1)

    # ── Monetary context (optional, for monetisation) ───────────────────────
    avg_ticket_price_etb: float | None = Field(
        default=None, ge=0,
        description="Average ticket price in ETB — improves revenue estimates"
    )

    # ── Free-form additional context text ───────────────────────────────────
    additional_context: str | None = Field(
        default=None,
        max_length=1000,
        description="Optional background text (e.g. 'peak season', 'Addis Ababa route')"
    )

    @field_validator("trip_date")
    @classmethod
    def _val_trip_date(cls, v: str | None) -> str | None:
        if v is None:
            return v
        import datetime
        try:
            datetime.date.fromisoformat(v)
        except ValueError as exc:
            raise ValueError("trip_date must be YYYY-MM-DD") from exc
        return v

    @field_validator("departure_time")
    @classmethod
    def _val_departure_time(cls, v: str | None) -> str | None:
        if v is None:
            return v
        import pandas as pd
        if pd.isna(pd.to_datetime(v, errors="coerce")):
            raise ValueError("departure_time must be a valid ISO datetime string")
        return v


# ── Scenario sub-model ────────────────────────────────────────────────────────

class ScenarioSummary(BaseModel):
    label:                str
    action:               str
    expected_revenue_etb: float
    expected_passengers:  float
    confidence:           str


# ── Demand & ETA KPI sub-models ───────────────────────────────────────────────

class DemandKPISummary(BaseModel):
    route_id:              int
    trip_date:             str
    predicted_tickets:     float
    occupancy_pct:         float
    capacity:              float
    demand_level:          str
    utilisation_band:      str
    unfilled_seats:        float
    revenue_estimate_etb:  float
    lost_revenue_etb:      float
    model_name:            str


class ETAKPISummary(BaseModel):
    route_id:           int
    departure_time:     str
    remaining_minutes:  float
    delay_minutes:      float
    estimated_arrival:  str | None
    delay_status:       str
    delay_band:         str
    punctuality_score:  float
    model_name:         str


# ── Top-level response ────────────────────────────────────────────────────────

class InsightResponse(BaseModel):
    status:    Literal["success"] = "success"
    route_id:  int
    # Structured evidence always returned so the UI can render charts/tables
    demand_kpis:  DemandKPISummary | None = None
    eta_kpis:     ETAKPISummary    | None = None
    scenarios:    list[ScenarioSummary]   = Field(default_factory=list)
    flags:        list[str]               = Field(default_factory=list)
    # Raw prediction dicts from the ML models (for full transparency)
    raw_demand:   dict[str, Any] | None = None
    raw_eta:      dict[str, Any] | None = None
    # Gemini's business intelligence narrative
    insight:         str = ""
    gemini_available: bool = False


class InsightErrorResponse(BaseModel):
    status:  Literal["fail"] = "fail"
    message: str
    detail:  str | None = None
