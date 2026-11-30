import sys
from pathlib import Path
import traceback

# ensure package imports work
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

try:
    import asyncio
    import pandas as pd
    from app.ml.eta_prediction.training.trainer import ETAModelTrainer
    from app.database.repository.sample_repository import SampleDataRepository

    async def main():
        repo = SampleDataRepository()
        data = await repo.fetch_eta_training_data()
        df = pd.DataFrame(data)
        trainer = ETAModelTrainer()
        result = trainer.train(df)
        print('Trained model:', result.model_name)
        print('Metrics:', result.metrics)

    asyncio.get_event_loop().run_until_complete(main())
except Exception:
    traceback.print_exc()
    raise
