"""ETA prediction trainer for the Teguzh Ethiopian intercity bus network.

Dataset characteristics (post task-1 rewrite)
----------------------------------------------
- 20 routes × ~730 days × 4 trips ≈ 58 400 rows
- 49 640 train / 8 760 test (85/15 chronological split)
- Feature set: rich temporal (cyclic hour/month), Ethiopian seasons,
  route catalogue metadata, traffic/weather indices, speed-derived features

Targets
-------
  remaining_minutes  — total predicted travel time remaining (continuous)
  delay_minutes      — delay versus planned schedule (continuous, can be 0)

Hyperparameter philosophy
-------------------------
Same as demand trainer: calibrated for the actual dataset size, conservative
max_depth/num_leaves to prevent memorising individual (route, departure)
combinations.  XGBoost/LightGBM/CatBoost are supported when installed.
"""
from __future__ import annotations

import copy
import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import Ridge
from sklearn.multioutput import MultiOutputRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

try:
    from xgboost import XGBRegressor
    _HAS_XGB = True
except Exception:
    _HAS_XGB = False

try:
    from lightgbm import LGBMRegressor
    _HAS_LGB = True
except Exception:
    _HAS_LGB = False

try:
    from catboost import CatBoostRegressor
    _HAS_CAT = True
except Exception:
    _HAS_CAT = False

from app.core.config import settings
from app.ml.common.feature_engineering import BaseFeatureEngineer
from app.ml.common.metrics import calculate_regression_metrics
from app.ml.common.model_loader import save_artifact
from app.ml.common.utils import ensure_directory
from app.ml.eta_prediction.preprocessing.pipeline import ETAPreprocessor


# ── Result dataclass ──────────────────────────────────────────────────────────

@dataclass(frozen=True)
class ETATrainingResult:
    task_type: str
    model_name: str
    best_metric: float
    metrics: dict[str, float]
    models: list[dict[str, Any]]
    selected_model: dict[str, Any]
    train_rows: int
    test_rows: int
    training_time_seconds: float
    model_path: str
    preprocessor_path: str
    feature_columns_path: str
    metadata_path: str


# ── Feature engineer ──────────────────────────────────────────────────────────

class ETAFeatureEngineer(BaseFeatureEngineer):
    """ETA-specific feature engineer (date column = departure_time)."""
    date_column = "departure_time"

    def transform(self, frame: pd.DataFrame) -> pd.DataFrame:
        frame = super().transform(frame)   # adds all shared + route catalogue features

        # ── Additional ETA-specific features ─────────────────────────────────
        if "distance_km" in frame.columns and "planned_duration_minutes" in frame.columns:
            safe_dur = frame["planned_duration_minutes"].replace(0, 1)
            frame["planned_duration_hours"] = (safe_dur / 60.0).round(4)
            frame["avg_speed_kmph"]  = (frame["distance_km"] / (safe_dur / 60.0)).round(3)
            frame["avg_speed_kmpm"]  = (frame["distance_km"] / safe_dur).round(4)
            # speed_vs_plan: ratio of actual planned speed to road-quality-adjusted ideal
            ideal_speed = frame["road_type"].map(
                {"paved": 80.0, "unpaved": 50.0}
            ).fillna(65.0)
            frame["speed_vs_plan"] = (frame["avg_speed_kmph"] / ideal_speed).round(4)

        # Peak / night flags derived from hour (hour already added by base class)
        frame["is_peak_hour"] = frame["hour"].isin([6, 7, 8, 16, 17, 18, 19]).astype(int)
        frame["is_night"]     = frame["hour"].isin([20, 21, 22, 23, 0, 1, 2, 3, 4, 5]).astype(int)

        # Traffic × weather interaction (non-linear: both bad → much worse delay)
        if "traffic_index" in frame.columns and "weather_index" in frame.columns:
            frame["traffic_index"]  = frame["traffic_index"].fillna(
                frame["traffic_index"].median()
            )
            frame["weather_index"]  = frame["weather_index"].fillna(
                frame["weather_index"].median()
            )
            frame["traffic_x_weather"] = (
                frame["traffic_index"] * frame["weather_index"]
            ).round(4)

        # Distance bucket: short/medium/long makes splits easier for tree models
        if "distance_km" in frame.columns:
            frame["distance_bucket"] = pd.cut(
                frame["distance_km"],
                bins=[0, 150, 350, 600, 9999],
                labels=["short", "medium", "long", "very_long"],
            ).astype(str)

        if "is_holiday" not in frame.columns:
            frame["is_holiday"] = 0
        if "demand_tier" in frame.columns:
            frame["demand_tier"] = frame["demand_tier"].astype(float)

        return frame


# ── Trainer ───────────────────────────────────────────────────────────────────

class ETAModelTrainer:
    """Train and persist ETA prediction models for all 20 Ethiopian routes."""

    def __init__(self, model_dir: str | Path | None = None) -> None:
        self.model_dir        = ensure_directory(
            model_dir or settings.resolved_model_store_path
        )
        self.feature_engineer = ETAFeatureEngineer()
        self.preprocessor     = ETAPreprocessor()

    # ── Public interface ──────────────────────────────────────────────────────

    @staticmethod
    def supported_algorithms() -> list[str]:
        algos = [
            "random_forest",
            "gradient_boosting",
            "extra_trees",
            "ridge",
        ]
        if _HAS_XGB: algos.append("xgboost")
        if _HAS_LGB: algos.append("lightgbm")
        if _HAS_CAT: algos.append("catboost")
        return algos

    def train(
        self,
        raw_frame: pd.DataFrame,
        algorithms: list[str] | None = None,
        progress_callback: Callable[[int, str], None] | None = None,
    ) -> ETATrainingResult:
        # ── 1. Feature engineering ────────────────────────────────────────────
        frame, targets, feature_columns = self._prepare_frame(raw_frame)
        if progress_callback:
            progress_callback(8, "ETA feature engineering complete")

        # ── 2. Chronological split ────────────────────────────────────────────
        frame  = frame.sort_values("departure_time").reset_index(drop=True)
        # targets may have been reset too — realign indices
        split_idx     = max(1, int(len(frame) * (1.0 - settings.train_test_split)))
        train_f       = frame.iloc[:split_idx].copy()
        test_f        = frame.iloc[split_idx:].copy()
        train_targets = targets.iloc[:split_idx].copy()
        test_targets  = targets.iloc[split_idx:].copy()

        # ── 3. Preprocessing ──────────────────────────────────────────────────
        feat_train = self.preprocessor.fit_transform(train_f, feature_columns)
        feat_test  = self.preprocessor.transform(test_f,   feature_columns)
        if progress_callback:
            progress_callback(16, "ETA preprocessing complete")

        # ── 4. Candidates ─────────────────────────────────────────────────────
        candidate_map = self._build_candidates()
        selected = [
            n for n in (algorithms or list(candidate_map.keys()))
            if n in candidate_map
        ]
        if not selected:
            raise ValueError("No valid ETA algorithms selected.")

        preprocessor_path    = save_artifact(
            copy.deepcopy(self.preprocessor), self.model_dir / "eta_preprocessor.pkl"
        )
        feature_columns_path = save_artifact(
            feature_columns, self.model_dir / "eta_feature_columns.pkl"
        )

        # ── 5. Train + evaluate ───────────────────────────────────────────────
        rows:       list[dict[str, Any]] = []
        best_row:   dict[str, Any] | None = None
        best_model: Any   = None
        best_name:  str   = ""
        best_score: float = float("inf")
        t_start           = time.perf_counter()
        n                 = len(selected)

        for idx, name in enumerate(selected, start=1):
            estimator = candidate_map[name]
            t0 = time.perf_counter()
            if progress_callback:
                pct = 16 + int(((idx - 1) / n) * 72)
                progress_callback(pct, f"Training ETA {name} …")

            estimator.fit(feat_train, train_targets)
            preds   = estimator.predict(feat_test)
            metrics = self._metric_summary(test_targets, preds)
            elapsed = time.perf_counter() - t0
            score   = metrics["remaining_minutes_rmse"]

            model_path = save_artifact(estimator, self.model_dir / f"eta_{name}_model.pkl")
            row = {
                "algorithm":             name,
                "metrics":               metrics,
                "training_time_seconds": round(elapsed, 4),
                "model_path":            str(model_path),
                "preprocessor_path":     str(preprocessor_path),
                "feature_columns_path":  str(feature_columns_path),
                "ranking_score":         score,
            }
            rows.append(row)

            if score < best_score:
                best_score = score
                best_name  = name
                best_model = estimator
                best_row   = row

            if progress_callback:
                progress_callback(16 + int((idx / n) * 72), f"Done {name}: RMSE={score:.2f}")

        if best_model is None:
            raise RuntimeError("No ETA model could be trained.")

        # ── 6. Persist ────────────────────────────────────────────────────────
        model_path    = save_artifact(best_model, self.model_dir / "eta_model.pkl")
        metadata_path = save_artifact(
            {
                "task_type":         "eta",
                "best_model":        best_name,
                "best_metric":       best_score,
                "metrics":           best_row["metrics"],
                "feature_columns":   feature_columns,
                "preprocessor_path": str(preprocessor_path),
                "target_columns":    ["remaining_minutes", "delay_minutes"],
                "models":            rows,
                "selected_model":    best_row,
                "train_rows":        int(len(train_f)),
                "test_rows":         int(len(test_f)),
            },
            self.model_dir / "eta_metadata.pkl",
        )

        if progress_callback:
            progress_callback(100, f"Best ETA model: {best_name} (RMSE {best_score:.2f})")

        return ETATrainingResult(
            task_type             = "eta",
            model_name            = best_name,
            best_metric           = best_score,
            metrics               = best_row["metrics"],
            models                = rows,
            selected_model        = best_row,
            train_rows            = int(len(train_f)),
            test_rows             = int(len(test_f)),
            training_time_seconds = round(time.perf_counter() - t_start, 4),
            model_path            = str(model_path),
            preprocessor_path     = str(preprocessor_path),
            feature_columns_path  = str(feature_columns_path),
            metadata_path         = str(metadata_path),
        )

    # ── Private helpers ───────────────────────────────────────────────────────

    def _prepare_frame(
        self, frame: pd.DataFrame
    ) -> tuple[pd.DataFrame, pd.DataFrame, list[str]]:
        if frame.empty:
            raise ValueError("ETA training data is empty.")
        enriched = self.feature_engineer.transform(frame)

        required = {"route_id", "departure_time", "remaining_minutes", "delay_minutes"}
        missing  = required.difference(enriched.columns)
        if missing:
            raise ValueError(f"ETA data missing columns: {sorted(missing)}")

        # delay_status is a human-readable label — not a feature
        enriched["delay_status"] = pd.cut(
            enriched["delay_minutes"],
            bins=[-np.inf, 0, 15, 45, np.inf],
            labels=["On Time", "Minor", "Moderate", "Heavy"],
        ).astype(str)

        dt_cols  = list(enriched.select_dtypes(
            include=["datetime64[ns]", "datetime64[ns, UTC]"]
        ).columns)
        exclude  = {
            "remaining_minutes", "delay_minutes",
            "arrival_time", "delay_status", "destination",
            *dt_cols,
        }
        feature_columns = [c for c in enriched.columns if c not in exclude]
        targets         = enriched[["remaining_minutes", "delay_minutes"]].copy()
        # Reset targets index to match enriched after sort
        targets.index   = enriched.index

        return enriched, targets, feature_columns

    def _metric_summary(
        self, y_true: pd.DataFrame, y_pred: np.ndarray
    ) -> dict[str, float]:
        r = calculate_regression_metrics(y_true["remaining_minutes"].to_numpy(), y_pred[:, 0])
        d = calculate_regression_metrics(y_true["delay_minutes"].to_numpy(),     y_pred[:, 1])
        a = calculate_regression_metrics(y_true.to_numpy().ravel(),              y_pred.ravel())
        return {
            "remaining_minutes_mae":  r.mae,  "remaining_minutes_rmse":  r.rmse,
            "remaining_minutes_mape": r.mape, "remaining_minutes_r2":    r.r2,
            "delay_minutes_mae":      d.mae,  "delay_minutes_rmse":      d.rmse,
            "delay_minutes_mape":     d.mape, "delay_minutes_r2":        d.r2,
            "overall_mae":            a.mae,  "overall_rmse":            a.rmse,
            "overall_mape":           a.mape, "overall_r2":              a.r2,
        }

    def _build_candidates(self) -> dict[str, Any]:
        rs = settings.random_state
        candidates: dict[str, Any] = {
            "random_forest": MultiOutputRegressor(
                RandomForestRegressor(
                    n_estimators      = 300,
                    max_depth         = 14,
                    min_samples_leaf  = 4,
                    max_features      = "sqrt",
                    n_jobs            = -1,
                    random_state      = rs,
                )
            ),
            "gradient_boosting": MultiOutputRegressor(
                GradientBoostingRegressor(
                    n_estimators      = 300,
                    max_depth         = 5,
                    learning_rate     = 0.05,
                    subsample         = 0.8,
                    min_samples_leaf  = 6,
                    random_state      = rs,
                )
            ),
            "extra_trees": MultiOutputRegressor(
                ExtraTreesRegressor(
                    n_estimators      = 300,
                    max_depth         = 14,
                    min_samples_leaf  = 4,
                    max_features      = "sqrt",
                    n_jobs            = -1,
                    random_state      = rs,
                )
            ),
            "ridge": Pipeline([
                ("scaler", StandardScaler()),
                ("model",  Ridge(alpha=1.0)),
            ]),
        }

        if _HAS_XGB:
            candidates["xgboost"] = MultiOutputRegressor(
                XGBRegressor(
                    n_estimators       = 400,
                    max_depth          = 6,
                    learning_rate      = 0.03,
                    subsample          = 0.85,
                    colsample_bytree   = 0.80,
                    min_child_weight   = 5,
                    reg_alpha          = 0.1,
                    reg_lambda         = 1.0,
                    objective          = "reg:squarederror",
                    n_jobs             = -1,
                    random_state       = rs,
                    verbosity          = 0,
                )
            )

        if _HAS_LGB:
            candidates["lightgbm"] = MultiOutputRegressor(
                LGBMRegressor(
                    n_estimators       = 400,
                    max_depth          = 7,
                    learning_rate      = 0.03,
                    num_leaves         = 63,
                    subsample          = 0.85,
                    colsample_bytree   = 0.80,
                    min_child_samples  = 10,
                    reg_alpha          = 0.05,
                    reg_lambda         = 0.5,
                    n_jobs             = -1,
                    random_state       = rs,
                    verbose            = -1,
                )
            )

        if _HAS_CAT:
            candidates["catboost"] = MultiOutputRegressor(
                CatBoostRegressor(
                    iterations         = 400,
                    depth              = 6,
                    learning_rate      = 0.04,
                    l2_leaf_reg        = 3.0,
                    subsample          = 0.85,
                    random_seed        = rs,
                    verbose            = False,
                )
            )

        return candidates
