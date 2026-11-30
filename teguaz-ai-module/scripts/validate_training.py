import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.services.training_service import TrainingService


async def main() -> None:
    service = TrainingService.from_settings()
    demand = await service.train_demand(algorithms=['random_forest', 'gradient_boosting', 'extra_trees', 'linear_regression'])
    eta = await service.train_eta(algorithms=['random_forest', 'gradient_boosting', 'extra_trees', 'linear_regression'])
    print('DEMAND', demand['task_type'], demand['model_name'], round(demand['best_metric'], 4), len(demand['models']))
    print('ETA', eta['task_type'], eta['model_name'], round(eta['best_metric'], 4), len(eta['models']))


if __name__ == '__main__':
    asyncio.run(main())
