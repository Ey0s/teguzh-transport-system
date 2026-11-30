from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any, Literal

from app.core.config import settings
from app.ml.common.model_loader import load_artifact, save_artifact
from app.services.prediction_service import invalidate_model_cache


TaskType = Literal["demand", "eta"]


class ModelRegistryService:
    def __init__(self, model_dir: str | Path | None = None) -> None:
        self.model_dir = Path(model_dir) if model_dir else settings.resolved_model_store_path

    def select_model(self, task_type: TaskType, algorithm: str) -> dict[str, Any]:
        prefix        = task_type
        metadata_path = self.model_dir / f"{prefix}_metadata.pkl"

        if not metadata_path.exists():
            raise FileNotFoundError(
                f"No metadata found for '{task_type}'. Train the model first."
            )
        metadata = load_artifact(metadata_path)

        models = metadata.get("models", [])
        match  = next((item for item in models if item.get("algorithm") == algorithm), None)
        if match is None:
            available = [item.get("algorithm") for item in models]
            raise ValueError(
                f"Algorithm '{algorithm}' is not available for {task_type}. "
                f"Available: {available}"
            )

        candidate_path = Path(match["model_path"])
        if not candidate_path.exists():
            raise FileNotFoundError(
                f"Model file for '{algorithm}' not found at '{candidate_path}'."
            )

        canonical_path = self.model_dir / f"{prefix}_model.pkl"
        shutil.copy2(candidate_path, canonical_path)

        # Update metadata atomically: write to a temp file then replace
        metadata["best_model"]    = algorithm
        metadata["best_metric"]   = match.get("ranking_score")
        metadata["selected_model"] = match
        save_artifact(metadata, metadata_path)

        # Evict the stale model from the in-process cache so the next prediction
        # call loads the newly selected model.
        invalidate_model_cache(prefix)

        return {
            "task_type":          task_type,
            "selected_algorithm": algorithm,
            "model_path":         str(canonical_path),
            "metadata_path":      str(metadata_path),
            "selected_model":     match,
        }