from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.config import settings
from app.services.demand_pipeline_service import DemandPipelineService

router = APIRouter(tags=["demand"])


def get_demand_pipeline_service() -> DemandPipelineService:
    return DemandPipelineService()


@router.post("/demand/train")
async def train_demand_pipeline(
    service: DemandPipelineService = Depends(get_demand_pipeline_service),
) -> dict[str, object]:
    result = await service.run()
    return {
        "status": "success",
        "message": "Demand pipeline training completed.",
        "data": {
            "source": result.source,
            "rows_used": result.rows_used,
            "training_result": result.training_result,
        },
    }


@router.post("/demand/retrain")
async def retrain_demand_pipeline(
    service: DemandPipelineService = Depends(get_demand_pipeline_service),
) -> dict[str, object]:
    result = await service.retrain()
    return {
        "status": "success",
        "message": "Demand pipeline retraining completed.",
        "data": {
            "source": result.source,
            "rows_used": result.rows_used,
            "training_result": result.training_result,
        },
    }


@router.get("/demand/status")
async def demand_status() -> dict[str, object]:
    return {
        "status": "success",
        "message": "Demand forecasting pipeline is ready.",
        "sample_data_enabled": settings.enable_sample_data,
    }
