import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Any

from app.analysis.market_analysis import get_market_analysis


ANALYSIS_CACHE_TTL_SECONDS = 10 * 60
MAX_ANALYSIS_CACHE_ENTRIES = 256

_analysis_cache: OrderedDict[tuple[str, str], tuple[float, dict[str, Any]]] = (
    OrderedDict()
)
_cache_lock = threading.Lock()
_key_locks: dict[tuple[str, str], threading.Lock] = {}


def _cached_analysis(
    key: tuple[str, str],
    calculate: Callable[[], dict[str, Any]],
) -> dict[str, Any]:
    now = time.monotonic()
    with _cache_lock:
        cached = _analysis_cache.get(key)
        if cached is not None:
            expires_at, result = cached
            if expires_at > now:
                _analysis_cache.move_to_end(key)
                return result
            del _analysis_cache[key]

        key_lock = _key_locks.setdefault(key, threading.Lock())

    with key_lock:
        now = time.monotonic()
        with _cache_lock:
            cached = _analysis_cache.get(key)
            if cached is not None:
                expires_at, result = cached
                if expires_at > now:
                    _analysis_cache.move_to_end(key)
                    return result
                del _analysis_cache[key]

        result = calculate()

        with _cache_lock:
            _analysis_cache[key] = (
                time.monotonic() + ANALYSIS_CACHE_TTL_SECONDS,
                result,
            )
            _analysis_cache.move_to_end(key)
            while len(_analysis_cache) > MAX_ANALYSIS_CACHE_ENTRIES:
                _analysis_cache.popitem(last=False)

        return result


def clear_analysis_cache() -> None:
    """Clear cached analyses, primarily for tests and operational resets."""
    with _cache_lock:
        _analysis_cache.clear()


def analyze_market(
    symbol: str,
    timeframe: str = "15m",
    limit: int = 500,
) -> dict:

    normalized_key = (symbol.strip().upper(), timeframe)
    return _cached_analysis(
        normalized_key,
        lambda: get_market_analysis(
            symbol=normalized_key[0],
            timeframe=timeframe,
            limit=limit,
        ),
    )
