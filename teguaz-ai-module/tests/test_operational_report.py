from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from app.api.routes.operational_report import generate_operational_report
from app.schemas.operational_report import OperationalReportRequest


class OperationalReportTests(IsolatedAsyncioTestCase):
    def setUp(self):
        self.payload = OperationalReportRequest.model_validate({
            "from": "2026-03-01",
            "to": "2026-04-30",
            "summary": {
                "trips": 12,
                "bookings": 30,
                "seats_sold": 42,
                "total_capacity": 60,
                "occupancy_pct": 70,
                "revenue": 12500,
                "completed_trips": 10,
                "cancelled_trips": 2,
            },
            "by_route": [{
                "origin": "Addis Ababa",
                "destination": "Bahir Dar",
                "bookings": 18,
                "revenue": 9000,
            }],
            "monthly_trend": [
                {
                    "month": "2026-03",
                    "trips": 5,
                    "bookings": 12,
                    "revenue": 5000,
                },
                {
                    "month": "2026-04",
                    "trips": 7,
                    "bookings": 18,
                    "revenue": 7500,
                },
            ],
            "booking_status": [{"status": "CONFIRMED", "count": 30}],
        })

    async def test_gemini_receives_database_aggregates(self):
        with (
            patch("app.api.routes.operational_report.gemini_service.is_ready", return_value=True),
            patch(
                "app.api.routes.operational_report.gemini_service.generate",
                new_callable=AsyncMock,
                return_value="FACT: 12 trips were recorded.",
            ) as generate,
        ):
            result = await generate_operational_report(self.payload)

        self.assertTrue(result.gemini_available)
        self.assertEqual(result.source, "gemini")
        self.assertIn('"revenue":12500.0', generate.await_args.args[1])
        self.assertIn('"month":"2026-03"', generate.await_args.args[1])

    async def test_structured_fallback_uses_database_totals_when_gemini_is_offline(self):
        with patch("app.api.routes.operational_report.gemini_service.is_ready", return_value=False):
            result = await generate_operational_report(self.payload)

        self.assertFalse(result.gemini_available)
        self.assertEqual(result.source, "structured")
        self.assertIn("12 trips and 30 bookings", result.insight)
        self.assertIn("12,500.00 ETB", result.insight)
        self.assertIn("increased by 2,500.00 ETB", result.insight)
        self.assertIn("6 more bookings", result.insight)
