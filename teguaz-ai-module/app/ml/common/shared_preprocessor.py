"""Shared preprocessing logic used by both DemandPreprocessor and ETAPreprocessor.

Having a single implementation eliminates the silent divergence risk that existed
when the two classes were identical copies in separate files.
"""
from __future__ import annotations

import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler


class TabularPreprocessor:
    """Handles numeric (median impute + scale) and categorical (constant impute + OHE) features.

    Returns a pandas DataFrame with the original numeric columns followed by the
    one-hot-encoded categorical columns.

    Usage
    -----
    preprocessor = TabularPreprocessor()
    train_df = preprocessor.fit_transform(train_frame, feature_columns)
    test_df  = preprocessor.transform(test_frame, feature_columns)
    """

    def __init__(self) -> None:
        self._transformer: ColumnTransformer | None = None
        self._feature_names: list[str] | None = None

    def _build_transformer(self, frame: pd.DataFrame, feature_columns: list[str]) -> ColumnTransformer:
        sub = frame[feature_columns]
        numeric_cols     = sub.select_dtypes(include=["number"]).columns.tolist()
        categorical_cols = sub.select_dtypes(include=["object", "category", "bool"]).columns.tolist()

        numeric_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ])
        categorical_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="constant", fill_value="__missing__")),
            ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ])

        transformers: list = []
        if numeric_cols:
            transformers.append(("num", numeric_pipeline, numeric_cols))
        if categorical_cols:
            transformers.append(("cat", categorical_pipeline, categorical_cols))

        return ColumnTransformer(transformers=transformers, remainder="drop")

    def fit_transform(self, frame: pd.DataFrame, feature_columns: list[str]) -> pd.DataFrame:
        self._transformer = self._build_transformer(frame, feature_columns)
        array = self._transformer.fit_transform(frame[feature_columns])

        # Build feature name list: numeric cols first, then OHE expanded names.
        # We derive numeric column order from the fitted transformer to be safe.
        names: list[str] = []
        for name, _step, cols in self._transformer.transformers_:
            if name == "num":
                names.extend(cols)
            elif name == "cat":
                ohe: OneHotEncoder = _step.named_steps["onehot"]
                names.extend(ohe.get_feature_names_out(cols).tolist())

        self._feature_names = names
        return pd.DataFrame(array, columns=self._feature_names, index=frame.index)

    def transform(self, frame: pd.DataFrame, feature_columns: list[str]) -> pd.DataFrame:
        if self._transformer is None or self._feature_names is None:
            raise RuntimeError("Preprocessor has not been fit. Call fit_transform first.")
        array = self._transformer.transform(frame[feature_columns])
        return pd.DataFrame(array, columns=self._feature_names, index=frame.index)
