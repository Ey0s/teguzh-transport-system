from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path


def ensure_directory(path: str | Path) -> Path:
    """Create *path* (and any parents) if it does not exist, then return it as a Path."""
    directory = Path(path)
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def current_utc_iso() -> str:
    """Return the current UTC time as an ISO 8601 string (timezone-aware)."""
    return datetime.now(tz=timezone.utc).isoformat()
