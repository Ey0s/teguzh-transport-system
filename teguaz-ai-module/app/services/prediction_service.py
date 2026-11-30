"""Prediction service — runs demand and ETA inference using trained model bundles.

Key design decisions
--------------------
* Models are loaded from disk on first use and cached in memory (thread-safe
  double-checked lock) so every inference call is sub-millisecond after the
  first warm-up.
* The SAME feature engineers that ran at training time are used at inference
  time.  This is the only correct way to guarantee feature parity — manual
  column construction was the source of the 'weekend not in index' bug.
* If a feature column is in the saved feature_columns list but absent from
  the inference frame after FE, it is filled with 0.  This covers optional
  lag/rolling columns that can't be computed from a single-row payload.
"""
from __future__ import annotations

import datetime
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pandas as pd

from app.core.config import settings
from app.ml.common.model_loader import load_artifact
from app.ml.common.route_catalogue import CAPACITY, get_route
# Canonical feature engineers — same classes used during training
from app.ml.demand_forecasting.training.trainer import DemandFeatureEngineer
from app.ml.eta_prediction.training.trainer import ETAFeatureEngineer

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class PredictionResponse:
    model_name:  str
    predictions: list[dict[str, Any]]


# ── In-process model cache ────────────────────────────────────────────────────
_cache: dict[str, tuple[Any, Any, list[str], dict[str, Any]]] = {}
_cache_lock = threading.Lock()


def _get_bundle(
    model_dir: Path, prefix: str
) -> tuple[Any, Any, list[str], dict[str, Any]]:
    if prefix in _cache:
        return _cache[prefix]
    with _cache_lock:
        if prefix in _cache:
            return _cache[prefix]
        try:
            bundle = (
                load_artifact(model_dir / f"{prefix}_model.pkl"),
                load_artifact(model_dir / f"{prefix}_preprocessor.pkl"),
                load_artifact(model_dir / f"{prefix}_feature_columns.pkl"),
                load_artifact(model_dir / f"{prefix}_metadata.pkl"),
            )
        except FileNotFoundError as exc:
            raise FileNotFoundError(
                f"Model bundle '{prefix}' not found in '{model_dir}'. "
                "Run a training job first via POST /api/v1/training/jobs."
            ) from exc
        _cache[prefix] = bundle
        logger.info("Loaded '%s' model bundle from disk and cached.", prefix)
        return bundle


def invalidate_model_cache(prefix: str | None = None) -> None:
    with _cache_lock:
        if prefix:
            _cache.pop(prefix, None)
        else:
            _cache.clear()


# ── Helper: fill missing columns with 0 ──────────────────────────────────────

def _fill_missing(frame: pd.DataFrame, feature_columns: list[str]) -> pd.DataFrame:
    """Add any feature_columns that are absent after FE with a neutral fill (0)."""
    for col in feature_columns:
        if col not in frame.columns:
            frame[col] = 0
    return frame


# ── Service ───────────────────────────────────────────────────────────────────

class PredictionService:
    def __init__(self, model_dir: str | Path | None = None) -> None:
        self.model_dir = (
            Path(model_dir) if model_dir else settings.resolved_model_store_path
        )

    def models_ready(self) -> bool:
        for prefix in ("demand", "eta"):
            for suffix in (
                "_model.pkl", "_preprocessor.pkl",
                "_feature_columns.pkl", "_metadata.pkl",
            ):
                if not (self.model_dir / f"{prefix}{suffix}").exists():
                    return False
        return True

    # ── Demand ────────────────────────────────────────────────────────────────

    def predict_demand(self, payload: dict[str, Any]) -> PredictionResponse:
        model, preprocessor, feature_columns, metadata = _get_bundle(
            self.model_dir, "demand"
        )

        # ── Build the inference frame ─────────────────────────────────────────
        # Start with what the caller provided, then enrich from the route
        # catalogue and run it through the SAME feature engineer used at
        # training so every column is produced identically.
        route_id = int(payload.get("route_id", 1))
        try:
            route = get_route(route_id)
        except KeyError:
            route = None

        row: dict[str, Any] = {
            "route_id":             route_id,
            "trip_date":            payload.get("trip_date") or datetime.date.today().isoformat(),
            # Route catalogue enrichment (mirrors what SyntheticDataService writes)
            "capacity":             CAPACITY,
            "distance_km":          route.distance_km          if route else 300.0,
            "duration_minutes":     route.duration_minutes      if route else 240.0,
            "base_price_etb":       route.base_price_etb        if route else 300.0,
            "road_type":            route.road_type             if route else "paved",
            "region":               route.region                if route else "oromia_east",
            "demand_tier":          float(route.demand_tier)    if route else 3.0,
            # Caller-supplied optionals
            "temperature":          float(payload.get("temperature") or 22.0),
            "is_holiday":           int(payload.get("is_holiday")   or 0),
            # Lag / rolling — the caller may supply these; if not we use the
            # route's long-run average as a neutral baseline.
            "prev_demand":          float(payload.get("previous_demand") or
                                         (route.base_demand if route else 28.0)),
            "rolling_7d":           float(payload.get("rolling_7d") or
                                         (route.base_demand if route else 28.0)),
            "rolling_30d":          float(payload.get("rolling_30d") or
                                         (route.base_demand if route else 28.0)),
            # targets — must be present for the FE but will NOT be in feature_columns
            "tickets_sold":         0,
            "occupancy_percentage": 0.0,
        }

        frame = pd.DataFrame([row])
        frame = DemandFeatureEngineer().transform(frame)
        frame = _fill_missing(frame, feature_columns)

        transformed = preprocessor.transform(frame, feature_columns)
        raw         = model.predict(transformed)[0]
        tickets     = round(float(max(0.0, min(float(CAPACITY), raw[0]))), 2)
        occupancy   = round(float(max(0.0, min(1.0,  raw[1]))), 4)

        return PredictionResponse(
            model_name=metadata["best_model"],
            predictions=[{
                "expected_tickets_sold": tickets,
                "occupancy_percentage":  occupancy,
                "demand_level":          self._bucket_demand(occupancy),
            }],
        )

    # ── ETA ───────────────────────────────────────────────────────────────────

    def predict_eta(self, payload: dict[str, Any]) -> PredictionResponse:
        model, preprocessor, feature_columns, metadata = _get_bundle(
            self.model_dir, "eta"
        )

        route_id = int(payload.get("route_id", 1))
        try:
            route = get_route(route_id)
        except KeyError:
            route = None

        departure_raw = (
            payload.get("departure_time")
            or datetime.datetime.now().isoformat()
        )

        row: dict[str, Any] = {
            "route_id":                 route_id,
            "departure_time":           departure_raw,
            # Route catalogue enrichment
            "distance_km":              float(payload.get("distance_km") or
                                             (route.distance_km if route else 300.0)),
            "planned_duration_minutes": float(payload.get("planned_duration_minutes") or
                                             (route.duration_minutes if route else 240.0)),
            "base_price_etb":           route.base_price_etb     if route else 300.0,
            "road_type":                route.road_type          if route else "paved",
            "region":                   route.region             if route else "oromia_east",
            "demand_tier":              float(route.demand_tier) if route else 3.0,
            # Caller-supplied optionals
            "traffic_index":            float(payload.get("traffic_index") or 0.35),
            "weather_index":            float(payload.get("weather_index") or 0.25),
            "is_holiday":               int(payload.get("is_holiday")      or 0),
            # targets — must be present for schema validation but excluded from features
            "remaining_minutes":        0.0,
            "delay_minutes":            0.0,
        }

        frame = pd.DataFrame([row])
        frame = ETAFeatureEngineer().transform(frame)
        frame = _fill_missing(frame, feature_columns)

        transformed   = preprocessor.transform(frame, feature_columns)
        raw           = model.predict(transformed)[0]
        remaining_min = round(float(max(0.0,  raw[0])), 2)
        delay_min     = round(float(raw[1]), 2)   # negative = early arrival, keep it

        estimated_arrival: str | None = None
        try:
            departure_dt      = pd.to_datetime(departure_raw)
            estimated_arrival = (
                departure_dt + datetime.timedelta(minutes=remaining_min)
            ).isoformat()
        except Exception:
            pass

        return PredictionResponse(
            model_name=metadata["best_model"],
            predictions=[{
                "remaining_minutes": remaining_min,
                "delay_minutes":     delay_min,
                "estimated_arrival": estimated_arrival,
                "delay_status":      self._bucket_delay(delay_min),
            }],
        )

    # ── Classifiers ───────────────────────────────────────────────────────────

    @staticmethod
    def _bucket_demand(occ: float) -> str:
        if occ < 0.35: return "Low"
        if occ < 0.65: return "Medium"
        if occ < 0.85: return "High"
        return "Very High"

    @staticmethod
    def _bucket_delay(minutes: float) -> str:
        if minutes <= 0:  return "Early / On Time"
        if minutes <= 15: return "Minor Delay"
        if minutes <= 45: return "Moderate Delay"
        return "Heavy Delay"
