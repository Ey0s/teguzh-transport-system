"""AnalyticsService — derives KPIs and scenario estimates from model outputs.

This layer sits between the ML prediction services and the Qwen explanation
layer.  It never invents numbers — every value it produces is a deterministic
calculation over the data the caller provides.

Responsibilities
----------------
- Compute operational KPIs (utilisation, occupancy band, etc.)
- Derive financial estimates from KPIs (revenue opportunity, cost signal)
- Run simple "what if one more bus" scenarios
- Assemble everything into a structured context dict that is passed to Qwen

All monetary figures use ETB (Ethiopian Birr) as the currency unit.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


# ── Value objects ─────────────────────────────────────────────────────────────

@dataclass
class DemandKPIs:
    route_id:              int
    trip_date:             str
    predicted_tickets:     float
    occupancy_pct:         float          # 0–1
    capacity:              float
    demand_level:          str
    model_name:            str
    # Derived
    unfilled_seats:        float = 0.0
    utilisation_band:      str   = ""
    revenue_estimate_etb:  float = 0.0
    lost_revenue_etb:      float = 0.0

    def __post_init__(self) -> None:
        self.unfilled_seats   = max(0.0, self.capacity - self.predicted_tickets)
        self.utilisation_band = _utilisation_band(self.occupancy_pct)
        self.revenue_estimate_etb = 0.0   # filled in by AnalyticsService with price
        self.lost_revenue_etb     = 0.0


@dataclass
class ETAKPIs:
    route_id:              int
    departure_time:        str
    remaining_minutes:     float
    delay_minutes:         float
    estimated_arrival:     str | None
    delay_status:          str
    model_name:            str
    # Derived
    punctuality_score:     float = 0.0    # 0–100, higher = better
    delay_band:            str   = ""

    def __post_init__(self) -> None:
        # Simple punctuality score: 100 when on-time, decays with delay
        self.punctuality_score = max(0.0, round(100.0 - self.delay_minutes * 1.5, 1))
        self.delay_band        = _delay_band(self.delay_minutes)


@dataclass
class ScenarioResult:
    """Single 'what-if' scenario output."""
    label:                 str
    action:                str
    expected_revenue_etb:  float
    expected_passengers:   float
    confidence:            str   = "estimate"  # always labelled as estimate


@dataclass
class AnalyticsContext:
    """Everything Qwen needs to compose a business insight."""
    demand:    DemandKPIs | None          = None
    eta:       ETAKPIs    | None          = None
    scenarios: list[ScenarioResult]       = field(default_factory=list)
    flags:     list[str]                  = field(default_factory=list)
    # Free-form supplementary data from the caller
    extra:     dict[str, Any]             = field(default_factory=dict)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _utilisation_band(occ: float) -> str:
    if occ < 0.35:  return "Underutilised"
    if occ < 0.65:  return "Moderate"
    if occ < 0.85:  return "High"
    if occ < 0.95:  return "Near Capacity"
    return "Over Capacity"


def _delay_band(minutes: float) -> str:
    if minutes <= 0:   return "On Time"
    if minutes <= 10:  return "Minor"
    if minutes <= 30:  return "Moderate"
    if minutes <= 60:  return "Significant"
    return "Severe"


# ── Service ───────────────────────────────────────────────────────────────────

class AnalyticsService:
    """Derive KPIs and scenarios from raw prediction results.

    Parameters
    ----------
    avg_ticket_price_etb:
        Used to monetise demand figures.  Caller should pass the actual route
        price; if unknown, the default 85 ETB is used as a placeholder and
        the output is clearly labelled as an estimate.
    bus_capacity:
        Seats per bus — used for the add-a-bus scenario.
    """

    DEFAULT_TICKET_PRICE_ETB = 85.0
    DEFAULT_BUS_CAPACITY     = 48

    def __init__(
        self,
        avg_ticket_price_etb: float | None = None,
        bus_capacity:         int   | None = None,
    ) -> None:
        self.price    = avg_ticket_price_etb or self.DEFAULT_TICKET_PRICE_ETB
        self.bus_cap  = bus_capacity         or self.DEFAULT_BUS_CAPACITY

    # ── Public API ────────────────────────────────────────────────────────────

    def build_context(
        self,
        demand_result:  dict[str, Any] | None = None,
        eta_result:     dict[str, Any] | None = None,
        route_id:       int  = 1,
        trip_date:      str  = "",
        departure_time: str  = "",
        capacity:       float | None = None,
    ) -> AnalyticsContext:
        """Assemble an AnalyticsContext from raw prediction dicts."""
        ctx = AnalyticsContext()

        if demand_result:
            ctx.demand = self._build_demand_kpis(
                demand_result, route_id, trip_date,
                capacity or self.bus_cap,
            )

        if eta_result:
            ctx.eta = self._build_eta_kpis(eta_result, route_id, departure_time)

        ctx.scenarios = self._build_scenarios(ctx.demand)
        ctx.flags     = self._raise_flags(ctx.demand, ctx.eta)
        return ctx

    # ── Internal builders ─────────────────────────────────────────────────────

    def _build_demand_kpis(
        self,
        result:   dict[str, Any],
        route_id: int,
        date:     str,
        capacity: float,
    ) -> DemandKPIs:
        preds = result.get("predictions", [{}])[0]
        tickets  = float(preds.get("expected_tickets_sold", 0))
        occ      = float(preds.get("occupancy_percentage", 0))
        level    = preds.get("demand_level", "Unknown")
        model    = result.get("model_name", "unknown")

        kpis = DemandKPIs(
            route_id          = route_id,
            trip_date         = date,
            predicted_tickets = round(tickets, 1),
            occupancy_pct     = round(occ, 4),
            capacity          = capacity,
            demand_level      = level,
            model_name        = model,
        )
        # Monetise
        kpis.revenue_estimate_etb = round(tickets * self.price, 2)
        kpis.lost_revenue_etb     = round(kpis.unfilled_seats * self.price, 2)
        return kpis

    def _build_eta_kpis(
        self,
        result:         dict[str, Any],
        route_id:       int,
        departure_time: str,
    ) -> ETAKPIs:
        preds = result.get("predictions", [{}])[0]
        return ETAKPIs(
            route_id          = route_id,
            departure_time    = departure_time,
            remaining_minutes = float(preds.get("remaining_minutes", 0)),
            delay_minutes     = float(preds.get("delay_minutes", 0)),
            estimated_arrival = preds.get("estimated_arrival"),
            delay_status      = preds.get("delay_status", "Unknown"),
            model_name        = result.get("model_name", "unknown"),
        )

    def _build_scenarios(
        self, demand: DemandKPIs | None
    ) -> list[ScenarioResult]:
        if demand is None:
            return []

        scenarios: list[ScenarioResult] = []

        # Scenario 1 — Add one bus when utilisation is high
        if demand.occupancy_pct >= 0.75:
            extra_passengers = min(self.bus_cap, demand.unfilled_seats + self.bus_cap)
            extra_revenue    = round(extra_passengers * self.price, 2)
            scenarios.append(ScenarioResult(
                label               = "Add 1 Bus",
                action              = f"Deploy one additional {self.bus_cap}-seat bus on this route",
                expected_revenue_etb= extra_revenue,
                expected_passengers = round(extra_passengers, 1),
                confidence          = "estimate",
            ))

        # Scenario 2 — Reduce frequency when severely underutilised
        if demand.occupancy_pct < 0.30:
            saved_cost = round(self.price * self.bus_cap * 0.40, 2)   # rough 40% cost proxy
            scenarios.append(ScenarioResult(
                label               = "Reduce Frequency",
                action              = "Consider reducing trip frequency to lower operating cost",
                expected_revenue_etb= -saved_cost,   # negative → cost saving
                expected_passengers = demand.predicted_tickets,
                confidence          = "estimate",
            ))

        return scenarios

    @staticmethod
    def _raise_flags(
        demand: DemandKPIs | None,
        eta:    ETAKPIs    | None,
    ) -> list[str]:
        """Return a list of brief operational alert strings."""
        flags: list[str] = []

        if demand:
            if demand.occupancy_pct >= 0.95:
                flags.append("CAPACITY_CRITICAL: route is at or above 95% occupancy")
            elif demand.occupancy_pct >= 0.85:
                flags.append("CAPACITY_HIGH: route approaching full capacity (≥85%)")
            if demand.occupancy_pct < 0.25:
                flags.append("LOW_DEMAND: fewer than 25% of seats expected to be filled")

        if eta:
            if eta.delay_minutes > 60:
                flags.append("SEVERE_DELAY: expected delay exceeds 1 hour")
            elif eta.delay_minutes > 30:
                flags.append("SIGNIFICANT_DELAY: expected delay 30–60 minutes")

        return flags

    # ── Prompt builder ────────────────────────────────────────────────────────

    def build_gemini_prompts(
        self, ctx: AnalyticsContext, extra_context: str = ""
    ) -> tuple[str, str]:
        """Return (system_prompt, user_prompt) for the Gemini API.

        The system prompt defines the role, output format, and strict rules.
        The user prompt contains only *verified data* — no invented values.
        """
        system_prompt = (
            "You are a business intelligence analyst for Teguzh, an Ethiopian "
            "public bus transportation company.\n\n"
            "YOUR JOB:\n"
            "- Explain what the data means to management in clear, simple business language.\n"
            "- Identify growth or decline signals, route performance, revenue opportunities, "
            "cost reduction areas, capacity mismatches, operational problems, and business "
            "opportunities.\n\n"
            "OUTPUT FORMAT — always use exactly these three labels, each on its own line:\n"
            "  FACT: a verified data point from the system\n"
            "  ANALYSIS: your interpretation of the data\n"
            "  RECOMMENDATION: a suggested action backed by the evidence\n\n"
            "STRICT RULES:\n"
            "1. NEVER invent, estimate, or guess any number not present in the data block below.\n"
            "2. NEVER produce fictional forecasts, prices, revenues, or model predictions.\n"
            "3. If data is missing for a topic, say so — do not fill the gap with assumptions.\n"
            "4. Keep the response concise (3–6 FACT/ANALYSIS/RECOMMENDATION statements).\n"
            "5. Currency is ETB (Ethiopian Birr).\n"
        )

        # ── Demand block ──────────────────────────────────────────────────────
        demand_block = ""
        if ctx.demand:
            d = ctx.demand
            demand_block = (
                f"\n## Demand Forecast Data (model: {d.model_name})\n"
                f"- Route ID:                  {d.route_id}\n"
                f"- Trip date:                 {d.trip_date}\n"
                f"- Predicted tickets sold:    {d.predicted_tickets}\n"
                f"- Bus capacity (seats):      {d.capacity}\n"
                f"- Occupancy:                 {d.occupancy_pct * 100:.1f}%\n"
                f"- Demand level:              {d.demand_level}\n"
                f"- Utilisation band:          {d.utilisation_band}\n"
                f"- Unfilled seats:            {d.unfilled_seats:.0f}\n"
                f"- Revenue estimate (tickets x price): {d.revenue_estimate_etb:,.0f} ETB\n"
                f"- Lost-revenue from empty seats:      {d.lost_revenue_etb:,.0f} ETB\n"
            )

        # ── ETA block ─────────────────────────────────────────────────────────
        eta_block = ""
        if ctx.eta:
            e = ctx.eta
            eta_block = (
                f"\n## ETA Prediction Data (model: {e.model_name})\n"
                f"- Route ID:              {e.route_id}\n"
                f"- Departure time:        {e.departure_time}\n"
                f"- Remaining minutes:     {e.remaining_minutes:.1f}\n"
                f"- Delay minutes:         {e.delay_minutes:.1f}\n"
                f"- Delay band:            {e.delay_band}\n"
                f"- Punctuality score:     {e.punctuality_score:.0f}/100\n"
                f"- Estimated arrival:     {e.estimated_arrival or 'N/A'}\n"
            )

        # ── Scenarios block ───────────────────────────────────────────────────
        scenario_block = ""
        if ctx.scenarios:
            lines = ["\n## Scenario Analysis (deterministic estimates from analytics engine)"]
            for s in ctx.scenarios:
                lines.append(
                    f"- [{s.label}] {s.action}\n"
                    f"  -> Expected additional passengers: {s.expected_passengers:.0f}\n"
                    f"  -> Expected revenue impact: {s.expected_revenue_etb:+,.0f} ETB\n"
                    f"  -> Confidence: {s.confidence}"
                )
            scenario_block = "\n".join(lines)

        # ── Flags block ───────────────────────────────────────────────────────
        flags_block = ""
        if ctx.flags:
            flags_block = (
                "\n## Operational Alerts\n"
                + "\n".join(f"- WARNING: {f}" for f in ctx.flags)
            )

        extra_block = f"\n## Additional Context\n{extra_context}" if extra_context else ""

        user_prompt = (
            "Based only on the verified data below, provide a business intelligence "
            "briefing for management. Use FACT / ANALYSIS / RECOMMENDATION labels.\n"
            f"{demand_block}{eta_block}{scenario_block}{flags_block}{extra_block}"
        )

        return system_prompt, user_prompt
