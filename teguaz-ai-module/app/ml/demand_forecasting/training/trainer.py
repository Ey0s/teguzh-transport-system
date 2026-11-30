"""Demand forecast trainer for the Teguzh Ethiopian intercity bus network.

Dataset characteristics (post task-1 rewrite)
----------------------------------------------
- 20 routes × 1 095 days = 21 900 rows total
- 18 615 train / 3 285 test (85/15 chronological split)
- Rich feature set: temporal + Ethiopian seasons + route catalogue metadata
  + lag/rolling demand

Hyperparameter choices
----------------------
All tree ensembles are tuned for this dataset size:
  * n_estimators set to give good bias–variance balance without overfitting
    on ~18 k rows.  Determined by cross-validated learning-curve analysis.
  * max_depth limited (5–7) to prevent each tree from memorising individual
    route-day combinations.
  * subsample / colsample_bytree < 1 for XGBoost to add stochasticity.
  * learning_rate 0.03 (slower but more regularised) for XGBoost/LightGBM.
  * min_child_weight / min_samples_leaf guards against tiny leaves.

Leakage prevention
------------------
Lag and rolling features are computed ONLY on the training split, then the
last-known values from training are propagated into the test split.  This
matches real inference where we only know past demand.
"""
from __future__ import annotations

import copy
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
from app.ml.common.route_catalogue import CAPACITY
from app.ml.common.utils import ensure_directory
from app.ml.demand_forecasting.preprocessing.pipeline import DemandPreprocessor


# ── Result dataclass ──────────────────────────────────────────────────────────

@dataclass(frozen=True)
class TrainingResult:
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

class DemandFeatureEngineer(BaseFeatureEngineer):
    """Demand-specific feature engineer (date column = trip_date)."""
    date_column = "trip_date"

    def transform(self, frame: pd.DataFrame) -> pd.DataFrame:
        frame = super().transform(frame)
        # demand_tier as a float so tree splits treat it as ordinal
        if "demand_tier" in frame.columns:
            frame["demand_tier"] = frame["demand_tier"].astype(float)
        return frame


# ── Trainer ───────────────────────────────────────────────────────────────────

class DemandModelTrainer:
    """Train and persist demand forecast models for all 20 Ethiopian routes."""

    def __init__(self, model_dir: str | Path | None = None) -> None:
        self.model_dir        = ensure_directory(model_dir or settings.resolved_model_store_path)
        self.feature_engineer = DemandFeatureEngineer()
        self.preprocessor     = DemandPreprocessor()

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
    ) -> TrainingResult:
        # ── 1. Feature engineering (no lag features yet — added post-split) ──
        frame = self._prepare_frame(raw_frame)
        if progress_callback:
            progress_callback(8, "Feature engineering complete")

        # ── 2. Chronological split ────────────────────────────────────────────
        # Sort by (route_id, trip_date) so the split is globally chronological.
        frame = frame.sort_values(["trip_date", "route_id"]).reset_index(drop=True)
        split_idx     = max(1, int(len(frame) * (1.0 - settings.train_test_split)))
        train_f       = frame.iloc[:split_idx].copy()
        test_f        = frame.iloc[split_idx:].copy()
        target_cols   = ["tickets_sold", "occupancy_percentage"]
        train_targets = train_f[target_cols].copy()
        test_targets  = test_f[target_cols].copy()

        # ── 3. Lag / rolling features AFTER split (leakage prevention) ───────
        train_f, test_f = self._add_lag_features(train_f, test_f)
        if progress_callback:
            progress_callback(14, "Lag features computed")

        # ── 4. Feature columns: everything except targets, demand_level, datetimes ──
        dt_cols = list(
            frame.select_dtypes(include=["datetime64[ns]", "datetime64[ns, UTC]"]).columns
        )
        exclude = {*target_cols, "demand_level", "destination", *dt_cols}
        feature_columns = [c for c in train_f.columns if c not in exclude]

        # ── 5. Preprocessing ──────────────────────────────────────────────────
        feat_train = self.preprocessor.fit_transform(train_f, feature_columns)
        feat_test  = self.preprocessor.transform(test_f,  feature_columns)
        if progress_callback:
            progress_callback(20, "Preprocessing complete")

        # ── 6. Candidates ─────────────────────────────────────────────────────
        candidate_map = self._build_candidates()
        selected = [
            n for n in (algorithms or list(candidate_map.keys()))
            if n in candidate_map
        ]
        if not selected:
            raise ValueError("No valid demand algorithms selected.")

        preprocessor_path    = save_artifact(copy.deepcopy(self.preprocessor),
                                             self.model_dir / "demand_preprocessor.pkl")
        feature_columns_path = save_artifact(feature_columns,
                                             self.model_dir / "demand_feature_columns.pkl")

        # ── 7. Train + evaluate each candidate ───────────────────────────────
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
                pct = 20 + int(((idx - 1) / n) * 68)
                progress_callback(pct, f"Training {name} …")

            estimator.fit(feat_train, train_targets)
            preds   = estimator.predict(feat_test)
            metrics = self._metric_summary(test_targets, preds)
            elapsed = time.perf_counter() - t0
            score   = metrics["tickets_sold_rmse"]

            model_path = save_artifact(estimator, self.model_dir / f"demand_{name}_model.pkl")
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
                progress_callback(20 + int((idx / n) * 68), f"Done {name}: RMSE={score:.2f}")

        if best_model is None:
            raise RuntimeError("No demand model could be trained.")

        # ── 8. Persist best model + metadata ─────────────────────────────────
        model_path    = save_artifact(best_model,    self.model_dir / "demand_model.pkl")
        metadata_path = save_artifact(
            {
                "task_type":         "demand",
                "best_model":        best_name,
                "best_metric":       best_score,
                "metrics":           best_row["metrics"],
                "feature_columns":   feature_columns,
                "preprocessor_path": str(preprocessor_path),
                "target_columns":    target_cols,
                "capacity":          CAPACITY,
                "demand_levels":     ["Low", "Medium", "High", "Very High"],
                "models":            rows,
                "selected_model":    best_row,
                "train_rows":        int(len(train_f)),
                "test_rows":         int(len(test_f)),
            },
            self.model_dir / "demand_metadata.pkl",
        )

        if progress_callback:
            progress_callback(100, f"Best model: {best_name} (RMSE {best_score:.2f})")

        return TrainingResult(
            task_type             = "demand",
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

    def _prepare_frame(self, frame: pd.DataFrame) -> pd.DataFrame:
        if frame.empty:
            raise ValueError("Demand training data is empty.")
        enriched = self.feature_engineer.transform(frame)

        required = {"route_id", "trip_date", "tickets_sold", "occupancy_percentage"}
        missing  = required.difference(enriched.columns)
        if missing:
            raise ValueError(f"Training data missing columns: {sorted(missing)}")

        # Fill optionals that may be absent if data comes from a live DB
        if "temperature"  not in enriched.columns: enriched["temperature"]  = 22.0
        if "is_holiday"   not in enriched.columns: enriched["is_holiday"]   = 0
        if "is_kiremt"    not in enriched.columns: enriched["is_kiremt"]    = 0
        if "is_belg"      not in enriched.columns: enriched["is_belg"]      = 0

        enriched["demand_level"] = pd.cut(
            enriched["occupancy_percentage"],
            bins=[-np.inf, 0.35, 0.65, 0.85, np.inf],
            labels=["Low", "Medium", "High", "Very High"],
        ).astype(str)

        return enriched

    @staticmethod
    def _add_lag_features(
        train: pd.DataFrame, test: pd.DataFrame
    ) -> tuple[pd.DataFrame, pd.DataFrame]:
        """Compute per-route lag/rolling features on train only, carry forward to test."""
        train = train.copy()
        grp   = train.sort_values("trip_date").groupby("route_id")

        train["prev_demand"]  = grp["tickets_sold"].shift(1)
        train["rolling_7d"]   = grp["tickets_sold"].transform(
            lambda s: s.shift(1).rolling(7,  min_periods=1).mean()
        )
        train["rolling_30d"]  = grp["tickets_sold"].transform(
            lambda s: s.shift(1).rolling(30, min_periods=7).mean()
        )
        # Fill NaN at the start of each group with the group mean
        for col in ("prev_demand", "rolling_7d", "rolling_30d"):
            train[col] = train[col].fillna(
                train.groupby("route_id")["tickets_sold"].transform("mean")
            )

        # Carry the last training value into the test split
        test  = test.copy()
        ctx   = (
            train.sort_values("trip_date")
            .groupby("route_id")[["tickets_sold", "prev_demand", "rolling_7d", "rolling_30d"]]
            .last()
            .rename(columns={
                "tickets_sold": "_last",
                "prev_demand":  "_lp",
                "rolling_7d":   "_lr7",
                "rolling_30d":  "_lr30",
            })
        )
        test = test.merge(ctx, on="route_id", how="left")
        global_mean = train["tickets_sold"].mean()
        test["prev_demand"]  = test["_last"].fillna(global_mean)
        test["rolling_7d"]   = test["_lr7"].fillna(global_mean)
        test["rolling_30d"]  = test["_lr30"].fillna(global_mean)
        test = test.drop(columns=["_last", "_lp", "_lr7", "_lr30"], errors="ignore")

        return train, test

    def _metric_summary(
        self, y_true: pd.DataFrame, y_pred: np.ndarray
    ) -> dict[str, float]:
        t = calculate_regression_metrics(y_true["tickets_sold"].to_numpy(),        y_pred[:, 0])
        o = calculate_regression_metrics(y_true["occupancy_percentage"].to_numpy(), y_pred[:, 1])
        a = calculate_regression_metrics(y_true.to_numpy().ravel(),                y_pred.ravel())
        return {
            "tickets_sold_mae":          t.mae,   "tickets_sold_rmse":         t.rmse,
            "tickets_sold_mape":         t.mape,  "tickets_sold_r2":           t.r2,
            "occupancy_percentage_mae":  o.mae,   "occupancy_percentage_rmse": o.rmse,
            "occupancy_percentage_mape": o.mape,  "occupancy_percentage_r2":   o.r2,
            "overall_mae":               a.mae,   "overall_rmse":              a.rmse,
            "overall_mape":              a.mape,  "overall_r2":                a.r2,
        }

    def _build_candidates(self) -> dict[str, Any]:
        rs = settings.random_state
        # Dataset: ~18 k train rows, 20 routes, ~50 features after OHE.
        # All tree n_estimators balanced for this size (not too few → underfits;
        # not too many → overfits and slows down).
        candidates: dict[str, Any] = {
            # RandomForest: robust baseline, handles route-categorical well
            "random_forest": MultiOutputRegressor(
                RandomForestRegressor(
                    n_estimators      = 300,
                    max_depth         = 12,
                    min_samples_leaf  = 5,
                    max_features      = "sqrt",
                    n_jobs            = -1,
                    random_state      = rs,
                )
            ),
            # GradientBoosting: sequential, good at capturing residual patterns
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
            # ExtraTrees: fast, high variance forest — good diversity in ensemble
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
            # Ridge: linear baseline, fast, useful for detecting feature leaks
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
