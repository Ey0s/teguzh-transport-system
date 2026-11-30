# Teguzh AI Module

Production-ready FastAPI project for two independent ML services:

1. Passenger Demand Forecasting
2. Bus ETA Prediction

This project is designed to integrate with your existing PostgreSQL database and SQLAlchemy models. It does not define database tables or ORM models. Instead, it provides repository interfaces and data-access adapters that you can wire to your own schema later.

## Architecture Overview

The code follows Clean Architecture:

- `app/api/` contains FastAPI routes, dependencies, and middleware.
- `app/core/` contains configuration, logging, and shared runtime concerns.
- `app/database/` contains the database session factory plus repository abstractions and adapter hooks.
- `app/ml/` contains all feature engineering, preprocessing, training, evaluation, prediction, visualization, and model persistence code.
- `app/schemas/` contains Pydantic request and response models.
- `app/services/` contains orchestration services such as model registry, retraining, and prediction logging.
- `app/utils/` contains reusable helpers.
- `tests/` contains unit and integration tests.
- `main.py` is the FastAPI entrypoint.

## Major Files

- `app/core/config.py`: centralized settings loaded from environment variables.
- `app/core/logging.py`: structured logging setup.
- `app/database/session.py`: SQLAlchemy session factory for plugging into your PostgreSQL database.
- `app/database/repository/base.py`: repository contracts you can implement against your own models.
- `app/ml/common/model_loader.py`: load/save helpers for trained models and metadata.
- `app/ml/demand_forecasting/`: complete pipeline for route-level passenger demand forecasting.
- `app/ml/eta_prediction/`: complete pipeline for remaining travel time and delay prediction.
- `app/api/routes/`: production REST endpoints for training and prediction.

## Database Integration

No schema is created here. To use your real data:

1. Implement the repository contracts in `app/database/repository/`.
2. Wire your SQLAlchemy models into those repository implementations.
3. Point `app/services/training_service.py` at your repository adapter.
4. Swap sample data generation for live query results when your database is ready.

## Where The Data Comes From

The demo training rows are generated in memory by [app/database/repository/sample_demand_repository.py](app/database/repository/sample_demand_repository.py). That repository creates route-level history with fields like `route_id`, `trip_date`, `tickets_sold`, `capacity`, `temperature`, `prev_demand`, `rolling_7d`, and `occupancy_percentage`.

When you are ready for production data, replace the methods in [app/database/repository/sqlalchemy_demand_repository.py](app/database/repository/sqlalchemy_demand_repository.py) with your own SQLAlchemy queries.

## Database-backed Admin Reports

The admin portal's operational report is scoped and aggregated by `teguaz-TS` from its PostgreSQL database. The backend sends only period totals, route aggregates, monthly trends, and booking-status counts to `POST /api/v1/operational-report`; this module uses those verified metrics to produce a Gemini narrative. The endpoint returns a structured, data-backed summary if Gemini is not configured or unavailable.

For service-to-service authentication, configure the same internal key as `API_KEY` here and `AI_MODULE_API_KEY` in `teguaz-TS`.

## How To Train And Retrain

The demand pipeline is exposed through these endpoints:

- `POST /api/v1/demand/train`
- `POST /api/v1/demand/retrain`
- `GET /api/v1/demand/status`

The generic model endpoints are still available:

- `POST /api/v1/models/train`
- `POST /api/v1/models/retrain`

Generated pickle artifacts in `app/ml/saved_models/` are excluded from Git because of their size. After a fresh checkout, train the models with `POST /api/v1/models/train` before using prediction endpoints.

With `ENABLE_SAMPLE_DATA=true`, the demand pipeline trains on demo data. Set `ENABLE_SAMPLE_DATA=false` after wiring your SQLAlchemy repository to train from the database.

## Running Locally

1. Create a virtual environment.
2. Install dependencies from `requirements.txt`.
3. Copy `.env.example` to `.env`.
4. Run `uvicorn main:app --reload`.

## API Endpoints

- `GET /health`
- `POST /forecast/demand`
- `POST /forecast/eta`
- `POST /models/train`
- `POST /models/retrain`
- `GET /models/status`
- `GET /models/metrics`
- `GET /forecast/history`
- `POST /api/v1/operational-report` — Gemini narrative from authorized database aggregates supplied by `teguaz-TS`

## Sample Data

If your database is not connected yet, the pipelines can train against generated sample data so the full flow remains runnable during development.
