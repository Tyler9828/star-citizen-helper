"""Talk to the UEX API 2.0 and keep a local cache.

The UEX token comes from data/settings.json (saved by the app's Settings box)
or the UEX_TOKEN environment variable. The token is never logged and never
sent back to the browser. It is only sent to UEX.
"""

from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE_URL = "https://api.uexcorp.uk/2.0/"
USER_AGENT = "StarCitizenHelper/0.1 (local tool)"
PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
SETTINGS_FILE = DATA_DIR / "settings.json"

# Long cache times on purpose. UEX caches the same data for 30 minutes to a day.
RESOURCES = {
    "commodities": ("commodities", {}, 3600),
    "commodities_prices_all": ("commodities_prices_all", {}, 1800),
    "terminals": ("terminals", {}, 43200),
    "items_prices_all": ("items_prices_all", {}, 43200),
    "vehicles": ("vehicles", {}, 43200),
    "categories": ("categories", {}, 86400),
}

CACHE_TTL_ROUTES = 1800
CACHE_TTL_ITEMS = 86400

_lock = threading.Lock()
_key_locks: dict[str, threading.Lock] = {}
_key_locks_guard = threading.Lock()


class UexError(Exception):
    """A friendly error from the UEX link."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def _read_settings() -> dict:
    try:
        with SETTINGS_FILE.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def get_token() -> tuple[str, str | None]:
    """Return (token, source). Source is 'settings', 'env' or None."""
    settings_token = str(_read_settings().get("uex_token") or "").strip()
    if settings_token:
        return settings_token, "settings"
    env_token = os.environ.get("UEX_TOKEN", "").strip()
    if env_token:
        return env_token, "env"
    return "", None


def save_token(token: str) -> bool:
    """Save the token to data/settings.json. An empty token removes it."""
    token = (token or "").strip()
    if len(token) > 500:
        raise ValueError("That token is too long. Copy only the token text.")
    if any(ch.isspace() for ch in token):
        raise ValueError("The token must be one line with no spaces.")
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with _lock:
        if token:
            payload = {"uex_token": token}
            tmp = SETTINGS_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            os.replace(tmp, SETTINGS_FILE)
        elif SETTINGS_FILE.exists():
            SETTINGS_FILE.unlink()
    return bool(token)


def _cache_path(key: str) -> Path:
    safe = "".join(ch for ch in key if ch.isalnum() or ch in "._-")
    return CACHE_DIR / f"{safe}.json"


def _read_cache(key: str) -> dict | None:
    try:
        with _cache_path(key).open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and isinstance(data.get("data"), list):
            return data
    except (OSError, ValueError):
        pass
    return None


def _write_cache(key: str, payload: dict) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = _cache_path(key)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload), encoding="utf-8")
    os.replace(tmp, path)


def cache_summary() -> dict:
    """Return {cache_key: fetched_at} for the cache files that exist."""
    out: dict[str, int] = {}
    if not CACHE_DIR.exists():
        return out
    for path in CACHE_DIR.glob("*.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(data, dict) and data.get("fetched_at"):
            out[path.stem] = int(data["fetched_at"])
    return out


def clear_cache() -> int:
    """Delete cached UEX replies. Returns how many files were removed."""
    removed = 0
    if CACHE_DIR.exists():
        for path in CACHE_DIR.glob("*.json"):
            try:
                path.unlink()
                removed += 1
            except OSError:
                pass
    return removed


def api_get(path: str, params: dict | None = None, timeout: int = 60):
    """Call UEX and return the 'data' list. Raises UexError on any problem."""
    url = BASE_URL + path.lstrip("/")
    if params:
        clean = {k: v for k, v in params.items() if v not in (None, "")}
        if clean:
            url += "?" + urlencode(clean)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    token, _source = get_token()
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(url, headers=headers)
    try:
        with urlopen(request, timeout=timeout) as response:
            raw = response.read()
    except HTTPError as exc:
        if exc.code in (401, 403):
            raise UexError(
                "UEX refused the request (HTTP %d). Check your UEX token in Settings." % exc.code,
                exc.code,
            ) from exc
        if exc.code == 429:
            raise UexError(
                "UEX is limiting requests right now (HTTP 429). Wait a minute and try again.",
                exc.code,
            ) from exc
        raise UexError("UEX returned an error (HTTP %d)." % exc.code, exc.code) from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise UexError("Could not reach UEX. Check your internet connection.") from exc
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise UexError("UEX sent a reply the app could not read.") from exc
    if not isinstance(payload, dict) or payload.get("status") != "ok":
        message = ""
        if isinstance(payload, dict):
            message = str(payload.get("message") or payload.get("status") or "")
        raise UexError("UEX did not return ok data%s." % (": " + message if message else "."))
    data = payload.get("data")
    if not isinstance(data, list):
        raise UexError("UEX sent an unexpected reply.")
    return data


def _lock_for(key: str) -> threading.Lock:
    with _key_locks_guard:
        lock = _key_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _key_locks[key] = lock
        return lock


def cached(key: str, path: str, params: dict | None = None, ttl: int = 1800) -> dict:
    """Return {'data', 'fetched_at', 'stale', 'error'} for one UEX resource.

    Uses the local cache while it is fresh. If UEX cannot be reached, an old
    cache file is used and marked stale, so the app still shows the last data.
    """
    now = int(time.time())
    with _lock_for(key):
        saved = _read_cache(key)
        if saved and now - int(saved.get("fetched_at", 0)) < ttl:
            return {"data": saved["data"], "fetched_at": int(saved["fetched_at"]), "stale": False, "error": None}
        try:
            data = api_get(path, params)
        except UexError as exc:
            if saved:
                return {
                    "data": saved["data"],
                    "fetched_at": int(saved.get("fetched_at", 0)),
                    "stale": True,
                    "error": str(exc),
                }
            raise
        _write_cache(key, {"fetched_at": now, "data": data})
        return {"data": data, "fetched_at": now, "stale": False, "error": None}


def resource(name: str) -> dict:
    """Load one of the named RESOURCES with its own cache time."""
    path, params, ttl = RESOURCES[name]
    return cached(name, path, params, ttl)


def items_for_category(category_id: int) -> dict:
    """Load /items for one category id (UEX requires id_category on /items)."""
    return cached(f"items_cat_{int(category_id)}", "items", {"id_category": int(category_id)}, CACHE_TTL_ITEMS)


def routes_for_commodity(commodity_id: int) -> dict:
    """Load UEX common routes for one commodity."""
    return cached(
        f"routes_commodity_{int(commodity_id)}",
        "commodities_routes",
        {"id_commodity": int(commodity_id)},
        CACHE_TTL_ROUTES,
    )
