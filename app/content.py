"""Load the New Content guide from one data file: content/new_content.json.

To update for the next patch, edit only that file. It is read fresh on every
request, so the app does not need a restart.
"""

from __future__ import annotations

import json
from pathlib import Path

CONTENT_FILE = Path(__file__).resolve().parent.parent / "content" / "new_content.json"

REQUIRED_KEYS = ("patch", "title", "sections", "ships", "links", "sources")


class ContentError(ValueError):
    """The New Content data file is missing or broken."""


def load_content(path: Path | None = None) -> dict:
    target = path or CONTENT_FILE
    try:
        raw = target.read_text(encoding="utf-8")
    except OSError as exc:
        raise ContentError("Could not read the New Content file: " + target.name) from exc
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise ContentError("The New Content file is not valid JSON: " + target.name) from exc
    if not isinstance(data, dict):
        raise ContentError("The New Content file must contain one JSON object.")
    missing = [key for key in REQUIRED_KEYS if key not in data]
    if missing:
        raise ContentError("The New Content file is missing: " + ", ".join(missing))
    return data
