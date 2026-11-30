from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ReportSummary(BaseModel):
    trips: int = Field(ge=0)
    bookings: int = Field(ge=0)
    seats_sold: int = Field(ge=0)
    total_capacity: int = Field(ge=0)
    occupancy_pct: float | None = Field(default=None, ge=0)
    revenue: float = Field(ge=0)
    completed_trips: int = Field(ge=0)
    cancelled_trips: int = Field(ge=0)


class RoutePerformance(BaseModel):
    origin: str = Field(max_length=100)
    destination: str = Field(max_length=100)
    bookings: int = Field(ge=0)
    revenue: float = Field(ge=0)


class MonthlyPerformance(BaseModel):
    month: str = Field(min_length=7, max_length=7)
    trips: int = Field(ge=0)
    bookings: int = Field(ge=0)
    revenue: float = Field(ge=0)


class BookingStatusCount(BaseModel):
    status: str = Field(max_length=30)
    count: int = Field(ge=0)


class OperationalReportRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    from_date: date | None = Field(default=None, alias="from")
    to_date: date | None = Field(default=None, alias="to")
    summary: ReportSummary
    by_route: list[RoutePerformance] = Field(default_factory=list, max_length=12)
    monthly_trend: list[MonthlyPerformance] = Field(default_factory=list, max_length=24)
    booking_status: list[BookingStatusCount] = Field(default_factory=list, max_length=16)


class OperationalReportResponse(BaseModel):
    insight: str
    gemini_available: bool
    source: Literal["gemini", "structured"]
