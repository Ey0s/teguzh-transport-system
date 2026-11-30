from __future__ import annotations

from fastapi import APIRouter, Depends

from app.schemas.forecast import DemandForecastRequest, ETAForecastRequest, ForecastResponse
from app.services.prediction_service import PredictionService

router = APIRouter(tags=["forecast"])


def get_prediction_service() -> PredictionService:
    return PredictionService()


@router.post("/forecast/demand", response_model=ForecastResponse)
async def forecast_demand(
    payload: DemandForecastRequest,
    service: PredictionService = Depends(get_prediction_service),
) -> ForecastResponse:
    result = service.predict_demand(payload.model_dump())
    return ForecastResponse(model_name=result.model_name, predictions=result.predictions)


@router.post("/forecast/eta", response_model=ForecastResponse)
async def forecast_eta(
    payload: ETAForecastRequest,
    service: PredictionService = Depends(get_prediction_service),
) -> ForecastResponse:
    result = service.predict_eta(payload.model_dump())
    return ForecastResponse(model_name=result.model_name, predictions=result.predictions)
