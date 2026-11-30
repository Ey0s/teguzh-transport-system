"""Shared feature-engineering base class.

Every subclass must set ``date_column`` as a class attribute and can call
``super().transform(frame)`` to get the full set of temporal + route features.

The Ethiopian calendar features (kiremt, belg, bega, meseret) are added here
because they are needed by both the demand and ETA engineers.
"""
from __future__ import annotations

import math

import pandas as pd

from app.ml.common.route_catalogue import BY_ID, REGION_CODES, CAPACITY


class BaseFeatureEngineer:
    """Reusable feature engineering for time-aware Ethiopian bus forecasting."""

    date_column: str  # must be set by subclass

    def transform(self, frame: pd.DataFrame) -> pd.DataFrame:
        frame = frame.copy()

        if self.date_column not in frame.columns:
            raise ValueError(f"Missing required date column: '{self.date_column}'")

        frame[self.date_column] = pd.to_datetime(frame[self.date_column], errors="coerce")
        frame = frame.sort_values(self.date_column).reset_index(drop=True)

        dt = frame[self.date_column]

        # ── Basic temporal ────────────────────────────────────────────────────
        frame["day_of_week"]    = dt.dt.dayofweek.fillna(0).astype(int)
        frame["month"]          = dt.dt.month.fillna(1).astype(int)
        frame["quarter"]        = dt.dt.quarter.fillna(1).astype(int)
        frame["hour"]           = dt.dt.hour.fillna(0).astype(int)
        frame["day_of_year"]    = dt.dt.dayofyear.fillna(1).astype(int)

        # ── Cyclic encodings ──────────────────────────────────────────────────
        frame["sin_month"]      = frame["month"].map(lambda v: math.sin(2 * math.pi * v / 12))
        frame["cos_month"]      = frame["month"].map(lambda v: math.cos(2 * math.pi * v / 12))
        frame["sin_dow"]        = frame["day_of_week"].map(lambda v: math.sin(2 * math.pi * v / 7))
        frame["cos_dow"]        = frame["day_of_week"].map(lambda v: math.cos(2 * math.pi * v / 7))
        frame["sin_hour"]       = frame["hour"].map(lambda v: math.sin(2 * math.pi * v / 24))
        frame["cos_hour"]       = frame["hour"].map(lambda v: math.cos(2 * math.pi * v / 24))

        # ── Calendar flags ────────────────────────────────────────────────────
        frame["is_month_start"] = dt.dt.is_month_start.fillna(False).astype(int)
        frame["is_month_end"]   = dt.dt.is_month_end.fillna(False).astype(int)
        frame["is_weekend"]     = (dt.dt.dayofweek >= 4).fillna(False).astype(int)   # Fri–Sat

        # ── Ethiopian calendar seasons ────────────────────────────────────────
        # kiremt  = main rains  Jun–Sep  (heaviest travel suppression)
        # belg    = short rains Feb–May  (moderate suppression)
        # bega    = dry season  Oct–Jan  (peak travel)
        # tsedey (meseret) = New Year season Sep–Oct (very high demand)
        if "is_kiremt" not in frame.columns:
            frame["is_kiremt"]  = frame["month"].isin([6, 7, 8, 9]).astype(int)
        if "is_belg" not in frame.columns:
            frame["is_belg"]    = frame["month"].isin([2, 3, 4, 5]).astype(int)
        frame["is_bega"]        = frame["month"].isin([10, 11, 12, 1]).astype(int)
        frame["is_new_year_season"] = frame["month"].isin([9, 10]).astype(int)

        # ── Route catalogue features ──────────────────────────────────────────
        # Enrich from route_catalogue if route_id is present and catalogue
        # columns are missing (they will already be present in the CSV).
        if "route_id" in frame.columns:
            if "distance_km" not in frame.columns:
                frame["distance_km"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].distance_km if rid in BY_ID else 300.0
                )
            if "duration_minutes" not in frame.columns:
                frame["duration_minutes"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].duration_minutes if rid in BY_ID else 240.0
                )
            if "base_price_etb" not in frame.columns:
                frame["base_price_etb"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].base_price_etb if rid in BY_ID else 300.0
                )
            if "demand_tier" not in frame.columns:
                frame["demand_tier"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].demand_tier if rid in BY_ID else 3
                )
            if "road_type" not in frame.columns:
                frame["road_type"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].road_type if rid in BY_ID else "paved"
                )
            if "region" not in frame.columns:
                frame["region"] = frame["route_id"].map(
                    lambda rid: BY_ID[rid].region if rid in BY_ID else "oromia_east"
                )

            # Numeric region code for tree models that can't use the string directly
            frame["region_code"] = frame["region"].map(
                lambda r: REGION_CODES.get(r, 2)
            ).fillna(2).astype(int)

            # Log-distance is a better predictor than raw km
            frame["log_distance"] = frame["distance_km"].apply(lambda x: math.log1p(max(1.0, x)))

            # Price-per-km is a proxy for route desirability / economic importance
            frame["price_per_km"] = (
                frame["base_price_etb"] / frame["distance_km"].clip(lower=1)
            ).round(4)

        if "capacity" not in frame.columns:
            frame["capacity"] = CAPACITY

        return frame
