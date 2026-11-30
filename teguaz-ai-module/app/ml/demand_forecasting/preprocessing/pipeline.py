"""Demand preprocessor — thin alias of the shared TabularPreprocessor."""
from app.ml.common.shared_preprocessor import TabularPreprocessor

# Kept as a named class so existing import sites (trainer, prediction_service)
# continue to work without change.
DemandPreprocessor = TabularPreprocessor
