from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class RegressionMetrics:
    mae: float
    rmse: float
    mape: float
    r2: float


def calculate_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> RegressionMetrics:
    error = y_true - y_pred
    mae = float(np.mean(np.abs(error)))
    rmse = float(math.sqrt(np.mean(error**2)))
    safe_divisor = np.where(y_true == 0, np.nan, y_true)
    mape = float(np.nanmean(np.abs(error / safe_divisor)) * 100)
    ss_res = float(np.sum(error**2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 if ss_tot == 0 else float(1 - (ss_res / ss_tot))
    return RegressionMetrics(mae=mae, rmse=rmse, mape=mape, r2=r2)
