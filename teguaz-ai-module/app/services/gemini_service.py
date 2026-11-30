"""GeminiService — thin async client for Google Gemini Flash API.

No subprocess, no local model files. Just an HTTP call to:
  POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent

The API key is read from settings.gemini_api_key (env: GEMINI_API_KEY).
If the key is empty, is_ready() returns False and the insights endpoint
falls back to the structured summary.
"""
from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"


class GeminiService:

    def __init__(self) -> None:
        self._api_key = settings.gemini_api_key
        self._model   = settings.gemini_model
        self._endpoint = f"{_BASE_URL}/{self._model}:generateContent"

    def is_ready(self) -> bool:
        """True when an API key is configured."""
        return bool(self._api_key)

    async def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Call Gemini Flash and return the generated text.

        Parameters
        ----------
        system_prompt
            Role / rules / output format instructions.
        user_prompt
            The verified data block + the question for the model.

        Raises
        ------
        RuntimeError
            If no API key is configured.
        httpx.HTTPStatusError
            On a non-2xx response from Google.
        """
        if not self._api_key:
            raise RuntimeError(
                "GEMINI_API_KEY is not set. Add it to .env to enable AI insights."
            )

        payload: dict[str, Any] = {
            "systemInstruction": {
                "parts": [{"text": system_prompt}],
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": user_prompt}],
                },
            ],
            "generationConfig": {
                "temperature":     settings.gemini_temperature,
                "maxOutputTokens":  settings.gemini_max_tokens,
                "topP":             0.95,
            },
        }

        async with httpx.AsyncClient(timeout=settings.gemini_timeout) as client:
            response = await client.post(
                self._endpoint,
                json=payload,
                headers={
                    "Content-Type":  "application/json",
                    "X-goog-api-key": self._api_key,
                },
            )
            response.raise_for_status()
            data = response.json()

        # Extract text from the first candidate
        candidates = data.get("candidates", [])
        if not candidates:
            logger.warning("Gemini returned no candidates: %s", data)
            return ""

        parts = candidates[0].get("content", {}).get("parts", [])
        return " ".join(p.get("text", "") for p in parts).strip()


# Module-level singleton
gemini_service = GeminiService()
