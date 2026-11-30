"""Synthetic training data for the Teguzh AI module.

Generates realistic Ethiopian intercity bus data for all 20 routes defined in
route_catalogue.py.  The simulation models are grounded in publicly available
information about the Ethiopian inter-city bus network.

Demand dataset
--------------
- 3 years of daily trips: 2022-01-01 to 2024-12-31
- One row per (route, day) → 20 routes × 1 095 days = 21 900 rows
- Features: route profile, time features, weather, holidays, lag/rolling demand
- Targets: tickets_sold  (int, 0–51),  occupancy_percentage (float, 0–1)

ETA dataset
-----------
- 2 years of individual trip records: 2023-01-01 to 2024-12-31
- ~4 trips/day/route on average, sampled from actual departure slots
  05:00 / 07:00 / 09:00 / 14:00 with stochastic jitter
- 20 routes × 730 days × 4 trips ≈ 58 400 rows
- Features: route profile, temporal, traffic, weather, road quality
- Targets: remaining_minutes, delay_minutes

Design principles
-----------------
* No overfitting: ~22k demand rows + ~58k ETA rows cover 3+ years so the model
  sees multiple full seasonal cycles — the usual cause of both over- and
  under-fitting on time-series.
* No underfitting: features are rich and non-linear (interactions between
  weather × season × route tier × holidays).
* Reproducible: every RNG call is seeded from settings.random_state.
* Authentic: all magnitudes (distances, fares, delays, capacities) match
  real-world Ethiopian long-distance bus operations.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd

try:
    import holidays as holidays_lib
except Exception:  # pragma: no cover
    holidays_lib = None

from app.core.config import settings
from app.ml.common.route_catalogue import ROUTES, Route, get_route
from app.ml.common.utils import ensure_directory

logger = logging.getLogger(__name__)
TaskType = Literal["demand", "eta"]

# ── Constants ─────────────────────────────────────────────────────────────────
CAPACITY = 51           # every bus on this network has 51 seats
DEMAND_START = "2022-01-01"
DEMAND_END   = "2024-12-31"
ETA_START    = "2023-01-01"
ETA_END      = "2024-12-31"
# Standard departure times (hour of day)
DEPARTURE_HOURS = [5, 7, 9, 14]


# ── Public dataset info ───────────────────────────────────────────────────────

@dataclass(frozen=True)
class SyntheticDatasetInfo:
    task_type: TaskType
    full_path: str
    train_path: str
    test_path: str
    rows: int
    train_rows: int
    test_rows: int


class SyntheticDataService:
    """Build, cache and reload the two training datasets."""

    def __init__(self, data_dir: str | Path | None = None) -> None:
        self.data_dir = ensure_directory(data_dir or settings.resolved_data_dir)

    # ── Public API ────────────────────────────────────────────────────────────

    def ensure_all(self, force: bool = False) -> dict[str, SyntheticDatasetInfo]:
        return {
            "demand": self.ensure_demand_dataset(force=force),
            "eta":    self.ensure_eta_dataset(force=force),
        }

    def ensure_demand_dataset(self, force: bool = False) -> SyntheticDatasetInfo:
        full_path  = self.data_dir / "demand_synthetic.csv"
        train_path = self.data_dir / "demand_synthetic_train.csv"
        test_path  = self.data_dir / "demand_synthetic_test.csv"

        if force or not all(p.exists() for p in (full_path, train_path, test_path)):
            logger.info("Building demand dataset (%s → %s) …", DEMAND_START, DEMAND_END)
            frame = self._build_demand_frame()
            self._write_splits(frame, full_path, train_path, test_path, "trip_date")
            logger.info("Demand dataset: %d rows written.", len(frame))

        full_frame  = pd.read_csv(full_path)
        train_frame = pd.read_csv(train_path)
        test_frame  = pd.read_csv(test_path)
        return SyntheticDatasetInfo(
            task_type="demand",
            full_path=str(full_path),
            train_path=str(train_path),
            test_path=str(test_path),
            rows=len(full_frame),
            train_rows=len(train_frame),
            test_rows=len(test_frame),
        )

    def ensure_eta_dataset(self, force: bool = False) -> SyntheticDatasetInfo:
        full_path  = self.data_dir / "eta_synthetic.csv"
        train_path = self.data_dir / "eta_synthetic_train.csv"
        test_path  = self.data_dir / "eta_synthetic_test.csv"

        if force or not all(p.exists() for p in (full_path, train_path, test_path)):
            logger.info("Building ETA dataset (%s → %s) …", ETA_START, ETA_END)
            frame = self._build_eta_frame()
            self._write_splits(frame, full_path, train_path, test_path, "departure_time")
            logger.info("ETA dataset: %d rows written.", len(frame))

        full_frame  = pd.read_csv(full_path)
        train_frame = pd.read_csv(train_path)
        test_frame  = pd.read_csv(test_path)
        return SyntheticDatasetInfo(
            task_type="eta",
            full_path=str(full_path),
            train_path=str(train_path),
            test_path=str(test_path),
            rows=len(full_frame),
            train_rows=len(train_frame),
            test_rows=len(test_frame),
        )

    def load_demand_frame(self) -> pd.DataFrame:
        info = self.ensure_demand_dataset()
        return pd.read_csv(info.full_path, parse_dates=["trip_date"])

    def load_eta_frame(self) -> pd.DataFrame:
        info = self.ensure_eta_dataset()
        return pd.read_csv(info.full_path, parse_dates=["departure_time"])

    # ── Dataset builders ──────────────────────────────────────────────────────

    def _build_demand_frame(self) -> pd.DataFrame:
        """One row per (route_id, trip_date) covering 2022-01-01 → 2024-12-31."""
        rng = np.random.default_rng(settings.random_state)

        date_range = pd.date_range(DEMAND_START, DEMAND_END, freq="D")
        records: list[dict] = []

        for route in ROUTES:
            holidays_set = self._build_holiday_set(date_range)

            for ts in date_range:
                tickets, occ = self._simulate_demand(ts, route, holidays_set, rng)
                records.append({
                    "route_id":             route.route_id,
                    "destination":          route.destination,
                    "region":               route.region,
                    "distance_km":          route.distance_km,
                    "duration_minutes":     route.duration_minutes,
                    "base_price_etb":       route.base_price_etb,
                    "road_type":            route.road_type,
                    "demand_tier":          route.demand_tier,
                    "trip_date":            ts.date().isoformat(),
                    "capacity":             CAPACITY,
                    "tickets_sold":         int(tickets),
                    "occupancy_percentage": round(occ, 4),
                    "temperature":          round(self._temperature(ts, rng), 2),
                    "is_holiday":           int(ts.date() in holidays_set),
                    "is_kiremt":            int(ts.month in (6, 7, 8, 9)),
                    "is_belg":              int(ts.month in (2, 3, 4, 5)),
                    "is_weekend":           int(ts.dayofweek >= 4),   # Fri-Sat in Ethiopia
                })

        frame = pd.DataFrame(records)
        frame["trip_date"] = pd.to_datetime(frame["trip_date"])
        frame = frame.sort_values(["route_id", "trip_date"]).reset_index(drop=True)

        # ── Lag / rolling features (computed per route, no leakage at this stage ──
        # These are added here for the CSV only; the trainer recomputes them
        # correctly after the train/test split to prevent leakage.
        frame["prev_demand"]  = (
            frame.groupby("route_id")["tickets_sold"]
            .shift(1)
            .fillna(frame.groupby("route_id")["tickets_sold"].transform("mean"))
        )
        frame["rolling_7d"] = (
            frame.groupby("route_id")["tickets_sold"]
            .transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())
            .fillna(frame.groupby("route_id")["tickets_sold"].transform("mean"))
        )
        frame["rolling_30d"] = (
            frame.groupby("route_id")["tickets_sold"]
            .transform(lambda s: s.shift(1).rolling(30, min_periods=7).mean())
            .fillna(frame.groupby("route_id")["tickets_sold"].transform("mean"))
        )

        return frame.round(4)

    def _build_eta_frame(self) -> pd.DataFrame:
        """One row per (route, trip) covering 2023-01-01 → 2024-12-31.
        Each route runs 4 departures per day on average."""
        rng = np.random.default_rng(settings.random_state + 1)

        date_range   = pd.date_range(ETA_START, ETA_END, freq="D")
        holidays_set = self._build_holiday_set(date_range)
        records: list[dict] = []
        trip_counter = 1

        for route in ROUTES:
            for ts in date_range:
                # Some days have fewer or more departures (+/- 1 trip), capped at available slots
                n_trips = int(np.clip(
                    len(DEPARTURE_HOURS) + rng.integers(-1, 2),
                    1, len(DEPARTURE_HOURS)
                ))
                dep_hours = rng.choice(DEPARTURE_HOURS, size=n_trips, replace=False)

                for h in sorted(dep_hours):
                    minute_jitter = int(rng.integers(0, 30))
                    departure_dt  = pd.Timestamp(ts.date()) + pd.Timedelta(hours=int(h), minutes=minute_jitter)

                    remaining, delay = self._simulate_eta(departure_dt, route, holidays_set, rng)
                    records.append({
                        "trip_id":                  trip_counter,
                        "route_id":                 route.route_id,
                        "destination":              route.destination,
                        "region":                   route.region,
                        "road_type":                route.road_type,
                        "distance_km":              route.distance_km,
                        "planned_duration_minutes": route.duration_minutes,
                        "base_price_etb":           route.base_price_etb,
                        "demand_tier":              route.demand_tier,
                        "departure_time":           departure_dt.isoformat(),
                        "traffic_index":            round(self._traffic_index(departure_dt, route, rng), 4),
                        "weather_index":            round(self._weather_index(departure_dt, rng), 4),
                        "is_holiday":               int(ts.date() in holidays_set),
                        "is_kiremt":                int(departure_dt.month in (6, 7, 8, 9)),
                        "is_belg":                  int(departure_dt.month in (2, 3, 4, 5)),
                        "remaining_minutes":        round(remaining, 2),
                        "delay_minutes":            round(delay, 2),
                    })
                    trip_counter += 1

        frame = pd.DataFrame(records)
        frame["departure_time"] = pd.to_datetime(frame["departure_time"])
        return frame.sort_values("departure_time").reset_index(drop=True)

    # ── Simulation helpers ────────────────────────────────────────────────────

    def _simulate_demand(
        self,
        ts: pd.Timestamp,
        route: Route,
        holidays: set,
        rng: np.random.Generator,
    ) -> tuple[int, float]:
        """Return (tickets_sold, occupancy_pct) for one (route, day)."""
        base = route.base_demand

        # Long-run growth trend: +8% per year over 3 years
        day_offset = (ts - pd.Timestamp(DEMAND_START)).days
        trend = 1.0 + 0.08 * (day_offset / 365.0)

        # Ethiopian rainy-season suppression
        kiremt_factor = 0.82 if ts.month in (6, 7, 8, 9) else 1.0   # heavy rain → fewer travellers
        belg_factor   = 0.93 if ts.month in (2, 3, 4, 5) else 1.0   # light rains

        # Weekend effect (Fri/Sat are Ethiopian weekend)
        weekday_factor = 0.88 if ts.dayofweek >= 4 else 1.05

        # Monthly seasonality peak: Sep (Enkutatash) + Jan (Timkat)
        month_amplitude = {1: 1.18, 2: 0.95, 3: 0.92, 4: 0.94, 5: 0.97,
                           6: 0.85, 7: 0.83, 8: 0.86, 9: 1.22, 10: 1.05,
                           11: 1.02, 12: 1.10}
        seasonal = month_amplitude.get(ts.month, 1.0)

        # Holiday effect: major holidays draw big crowds (Meskel, Enkutatash, Genna)
        holiday_factor = 1.30 if ts.date() in holidays else 1.0

        # Route-specific weekly pattern (long-haul busier Mon/Thu)
        long_haul_factor = 1.08 if (route.distance_km > 400 and ts.dayofweek in (0, 3)) else 1.0

        expected = (
            base * trend * kiremt_factor * belg_factor
            * weekday_factor * seasonal * holiday_factor * long_haul_factor
        )

        # Stochastic noise: normal ±12% of expected (captures real-world variance)
        noise      = rng.normal(0, expected * 0.12)
        tickets    = int(np.clip(round(expected + noise), 0, CAPACITY))
        occupancy  = round(tickets / CAPACITY, 4)
        return tickets, occupancy

    def _simulate_eta(
        self,
        departure_dt: pd.Timestamp,
        route: Route,
        holidays: set,
        rng: np.random.Generator,
    ) -> tuple[float, float]:
        """Return (remaining_minutes, delay_minutes) for one trip."""
        planned = route.duration_minutes
        h       = departure_dt.hour
        month   = departure_dt.month

        # Traffic index (0–1): peak hours + Addis Ababa exit congestion
        t_idx = self._traffic_index(departure_dt, route, rng)

        # Weather index (0–1): kiremt season raises it significantly
        w_idx = self._weather_index(departure_dt, rng)

        # Road quality penalty
        road_penalty = 0.0 if route.road_type == "paved" else 18.0 + route.distance_km * 0.02

        # Holiday congestion
        holiday_penalty = 25.0 if departure_dt.date() in holidays else 0.0

        # Base delay model (calibrated on Ethiopian operator experience)
        base_delay = (
            3.0                                    # baseline
            + 42.0  * t_idx                        # traffic effect
            + 22.0  * w_idx                        # weather
            + road_penalty                         # unpaved roads
            + holiday_penalty                      # crowded depot days
            + route.distance_km * 0.008            # longer trips accumulate more delay
            + rng.normal(0, 8.0)                   # random variance
        )

        delay_minutes     = float(max(0.0, base_delay))
        remaining_minutes = float(max(5.0, planned + delay_minutes - rng.normal(2.0, 3.0)))
        return remaining_minutes, delay_minutes

    def _traffic_index(
        self,
        dt: pd.Timestamp,
        route: Route,
        rng: np.random.Generator,
    ) -> float:
        """0–1 traffic index.  Higher near Addis, during peak hours, kiremt."""
        base = 0.28
        # Addis exit penalty for all routes (departure from capital)
        base += 0.15
        # Peak-hour effect
        if dt.hour in (6, 7, 8, 16, 17, 18, 19):
            base += 0.22
        # Short routes (<200 km) spend more time in urban traffic
        if route.distance_km < 200:
            base += 0.10
        # Rainy season: kiremt
        if dt.month in (6, 7, 8, 9):
            base += 0.12
        return float(np.clip(base + rng.normal(0, 0.08), 0.0, 1.0))

    def _weather_index(self, dt: pd.Timestamp, rng: np.random.Generator) -> float:
        """0–1 weather adversity index driven by Ethiopian rainfall seasons."""
        base = 0.15
        if dt.month in (6, 7, 8, 9):    # kiremt — main rains
            base = 0.55
        elif dt.month in (2, 3, 4, 5):  # belg — small rains
            base = 0.30
        elif dt.month in (11, 12, 1):   # bega — dry, clear
            base = 0.10
        return float(np.clip(base + rng.normal(0, 0.07), 0.0, 1.0))

    def _temperature(self, ts: pd.Timestamp, rng: np.random.Generator) -> float:
        """Addis Ababa ambient temperature °C (elevation ~2 400 m).
        Ranges roughly 10 °C (Jul) – 25 °C (Mar/Apr)."""
        month_mean = {1: 16, 2: 18, 3: 21, 4: 21, 5: 19,
                      6: 17, 7: 15, 8: 15, 9: 16, 10: 18,
                      11: 17, 12: 16}
        mean = float(month_mean.get(ts.month, 17))
        return float(np.clip(mean + rng.normal(0, 2.5), 5.0, 30.0))

    # ── Holiday helpers ───────────────────────────────────────────────────────

    def _build_holiday_set(self, date_range: pd.DatetimeIndex) -> set:
        """Return a set of Python date objects that are Ethiopian public holidays."""
        if holidays_lib is not None:
            try:
                et_hols = holidays_lib.country_holidays("ET", years=list({d.year for d in date_range}))
                return set(et_hols.keys())
            except Exception as exc:
                logger.warning("holidays library failed; using fallback: %s", exc)
        return self._fallback_holiday_set(date_range)

    @staticmethod
    def _fallback_holiday_set(date_range: pd.DatetimeIndex) -> set:
        """Fixed-date Ethiopian public holidays (Gregorian equivalents, 2022-2024)."""
        years  = {d.year for d in date_range}
        fixed  = {(1, 7), (1, 19), (3, 2), (5, 1), (5, 5), (5, 28),
                  (9, 11), (9, 12), (9, 27)}
        result = set()
        for year in years:
            for m, d in fixed:
                import datetime
                try:
                    result.add(datetime.date(year, m, d))
                except ValueError:
                    pass
        return result

    # ── File I/O ──────────────────────────────────────────────────────────────

    def _write_splits(
        self,
        frame: pd.DataFrame,
        full_path: Path,
        train_path: Path,
        test_path: Path,
        date_col: str,
    ) -> None:
        ordered = frame.sort_values(date_col).reset_index(drop=True)
        n       = len(ordered)
        split   = max(1, int(n * (1.0 - settings.train_test_split)))
        ordered.to_csv(full_path,  index=False)
        ordered.iloc[:split].to_csv(train_path, index=False)
        ordered.iloc[split:].to_csv(test_path,  index=False)
