"""POST /api/v1/insights

Pipeline
--------
1. Validate the request.
2. If models are trained -> call demand forecast + ETA prediction services.
3. Feed the raw ML outputs into AnalyticsService to derive KPIs and scenarios.
4. Build the Gemini prompt via AnalyticsService.build_gemini_prompts().
5. If Gemini is available -> generate the business-language insight narrative.
6. Return a structured InsightResponse that includes ALL evidence (KPIs,
   scenarios, raw predictions, flags) plus the Gemini narrative.

Graceful degradation
--------------------
- If ML models are not yet trained, the endpoint returns the KPIs/scenarios
  with an empty insight and a clear message.
- If Gemini is unavailable, the endpoint still returns all KPIs/scenarios; the
  ``insight`` field contains a plain textual summary built from structured data
  instead of the LLM narrative.
"""
from __future__ import annotations

import logging
from dataclasses import asdict
from datetime import date as _date
from typing import Any

from fastapi import APIRouter, HTTPException

from app.schemas.insights import (
    DemandKPISummary,
    ETAKPISummary,
    InsightRequest,
    InsightResponse,
    ScenarioSummary,
)
from app.services.analytics_service import AnalyticsContext, AnalyticsService
from app.services.gemini_service import gemini_service
from app.services.prediction_service import PredictionService

logger = logging.getLogger(__name__)
router = APIRouter(tags=["insights"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _fallback_narrative(ctx: AnalyticsContext) -> str:
    """Return a plain structured summary when Gemini is unavailable.

    This ensures the endpoint always delivers value even without the LLM.
    """
    lines: list[str] = []

    if ctx.demand:
        d = ctx.demand
        lines.append(
            f"FACT: Route {d.route_id} on {d.trip_date} is forecast to sell "
            f"{d.predicted_tickets:.0f} tickets out of {d.capacity:.0f} seats "
            f"({d.occupancy_pct * 100:.1f}% occupancy, {d.utilisation_band})."
        )
        lines.append(
            f"FACT: Estimated revenue from ticket sales: "
            f"{d.revenue_estimate_etb:,.0f} ETB. "
            f"Potential lost revenue from {d.unfilled_seats:.0f} empty seats: "
            f"{d.lost_revenue_etb:,.0f} ETB."
        )
        if d.occupancy_pct >= 0.85:
            lines.append(
                f"ANALYSIS: The route is operating at high or near-full capacity. "
                f"Demand is classified as '{d.demand_level}'. "
                f"There is limited room to absorb additional passengers."
            )
        elif d.occupancy_pct < 0.35:
            lines.append(
                f"ANALYSIS: The route shows low occupancy. "
                f"The demand level is classified as '{d.demand_level}'. "
                f"Operating at this utilisation may not cover full costs."
            )

    if ctx.eta:
        e = ctx.eta
        lines.append(
            f"FACT: ETA model predicts {e.remaining_minutes:.0f} minutes remaining "
            f"with a delay of {e.delay_minutes:.0f} minutes "
            f"({e.delay_status}, punctuality score {e.punctuality_score:.0f}/100)."
        )
        if e.delay_minutes > 30:
            lines.append(
                "ANALYSIS: Significant delay detected. "
                "This may affect passenger satisfaction and downstream schedule adherence."
            )

    for s in ctx.scenarios:
        direction = "increase" if s.expected_revenue_etb >= 0 else "reduce costs by"
        amount    = abs(s.expected_revenue_etb)
        lines.append(
            f"RECOMMENDATION: {s.action}. "
            f"Scenario analysis estimates this could {direction} "
            f"approximately {amount:,.0f} ETB (this is an estimate, not a guarantee)."
        )

    for flag in ctx.flags:
        lines.append(f"ANALYSIS: Operational alert — {flag}.")

    return "\n\n".join(lines) if lines else "Insufficient data to generate an insight."


def _kpi_to_demand_summary(kpis: Any) -> DemandKPISummary:
    return DemandKPISummary(
        route_id             = kpis.route_id,
        trip_date            = kpis.trip_date,
        predicted_tickets    = kpis.predicted_tickets,
        occupancy_pct        = kpis.occupancy_pct,
        capacity             = kpis.capacity,
        demand_level         = kpis.demand_level,
        utilisation_band     = kpis.utilisation_band,
        unfilled_seats       = kpis.unfilled_seats,
        revenue_estimate_etb = kpis.revenue_estimate_etb,
        lost_revenue_etb     = kpis.lost_revenue_etb,
        model_name           = kpis.model_name,
    )


def _kpi_to_eta_summary(kpis: Any) -> ETAKPISummary:
    return ETAKPISummary(
        route_id           = kpis.route_id,
        departure_time     = kpis.departure_time,
        remaining_minutes  = kpis.remaining_minutes,
        delay_minutes      = kpis.delay_minutes,
        estimated_arrival  = kpis.estimated_arrival,
        delay_status       = kpis.delay_status,
        delay_band         = kpis.delay_band,
        punctuality_score  = kpis.punctuality_score,
        model_name         = kpis.model_name,
    )


# ── Endpoint ──────────────────────────────────────────────────────────────────

@router.post("/insights", response_model=InsightResponse)
async def generate_insight(payload: InsightRequest) -> InsightResponse:
    """Run demand + ETA models, compute KPIs, run scenarios, then call Gemini.

    Returns structured evidence (always) plus Gemini's business narrative
    (when available).
    """
    prediction_svc = PredictionService()
    analytics_svc  = AnalyticsService(
        avg_ticket_price_etb=payload.avg_ticket_price_etb,
        bus_capacity=int(payload.capacity) if payload.capacity else None,
    )

    # ── 1. Defaults ───────────────────────────────────────────────────────────
    today          = _date.today().isoformat()
    trip_date      = payload.trip_date      or today
    departure_time = payload.departure_time or f"{today}T08:00:00"

    raw_demand: dict[str, Any] | None = None
    raw_eta:    dict[str, Any] | None = None

    # ── 2. Call ML models (only if trained) ───────────────────────────────────
    models_ready = prediction_svc.models_ready()

    if models_ready:
        demand_payload: dict[str, Any] = {
            "trip_date":       trip_date,
            "route_id":        payload.route_id,
            "previous_demand": payload.previous_demand,
            "capacity":        payload.capacity or analytics_svc.bus_cap,
            "temperature":     payload.temperature,
            "is_holiday":      payload.is_holiday or 0,
        }
        try:
            dr             = prediction_svc.predict_demand(demand_payload)
            raw_demand     = {"model_name": dr.model_name, "predictions": dr.predictions}
        except FileNotFoundError as exc:
            logger.warning("Demand model unavailable: %s", exc)
        except Exception as exc:
            logger.error("Demand prediction error: %s", exc, exc_info=True)

        eta_payload: dict[str, Any] = {
            "departure_time":           departure_time,
            "route_id":                 payload.route_id,
            "planned_duration_minutes": payload.planned_duration_minutes,
            "traffic_index":            payload.traffic_index,
            "weather_index":            payload.weather_index,
            "distance_km":              payload.distance_km,
            "is_holiday":               payload.is_holiday or 0,
        }
        try:
            er         = prediction_svc.predict_eta(eta_payload)
            raw_eta    = {"model_name": er.model_name, "predictions": er.predictions}
        except FileNotFoundError as exc:
            logger.warning("ETA model unavailable: %s", exc)
        except Exception as exc:
            logger.error("ETA prediction error: %s", exc, exc_info=True)

    # ── 3. Analytics — KPIs + scenarios ──────────────────────────────────────
    ctx = analytics_svc.build_context(
        demand_result  = raw_demand,
        eta_result     = raw_eta,
        route_id       = payload.route_id,
        trip_date      = trip_date,
        departure_time = departure_time,
        capacity       = payload.capacity,
    )

    # ── 4. Gemini narrative ────────────────────────────────────────────────
    gemini_available = gemini_service.is_ready()
    insight_text     = ""

    if not models_ready:
        insight_text = (
            "Models have not been trained yet. "
            "Please train both the Demand Forecast and ETA models first, "
            "then request an insight."
        )
    elif raw_demand is None and raw_eta is None:
        insight_text = (
            "Neither the demand forecast nor the ETA model could be reached. "
            "Check that both models are trained and available."
        )
    elif gemini_available:
        system_prompt, user_prompt = analytics_svc.build_gemini_prompts(
            ctx,
            extra_context=payload.additional_context or "",
        )
        try:
            insight_text = await gemini_service.generate(system_prompt, user_prompt)
        except Exception as exc:
            logger.error("Gemini generation error: %s", exc, exc_info=True)
            insight_text = _fallback_narrative(ctx)
            gemini_available = False
    else:
        # Gemini offline — use the structured fallback so the caller still gets value
        insight_text = _fallback_narrative(ctx)

    # ── 5. Assemble response ──────────────────────────────────────────────────
    return InsightResponse(
        route_id       = payload.route_id,
        demand_kpis   = _kpi_to_demand_summary(ctx.demand) if ctx.demand else None,
        eta_kpis      = _kpi_to_eta_summary(ctx.eta)       if ctx.eta    else None,
        scenarios     = [
            ScenarioSummary(
                label                = s.label,
                action               = s.action,
                expected_revenue_etb = s.expected_revenue_etb,
                expected_passengers  = s.expected_passengers,
                confidence           = s.confidence,
            )
            for s in ctx.scenarios
        ],
        flags         = ctx.flags,
        raw_demand    = raw_demand,
        raw_eta       = raw_eta,
        insight       = insight_text,
        gemini_available = gemini_available,
    )
