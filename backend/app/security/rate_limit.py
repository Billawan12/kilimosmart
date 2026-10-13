"""A small in-memory limiter that counts events inside a sliding time window.

It is used to slow down password guessing and bulk account requests. The counts live in the
memory of one server process, so they reset when the server restarts and are not shared between
several processes. That is enough for a single-server prototype; a production system with more
than one process would keep the counts in a shared store such as Redis.
"""
import math
import threading
import time
from collections import deque
from collections.abc import Callable

_MAX_KEYS = 10_000  # memory bound: when exceeded, keys with no recent events are dropped


class SlidingWindowLimiter:
    def __init__(self, max_events: int, window_seconds: float, clock: Callable[[], float] = time.monotonic):
        if max_events < 1 or window_seconds <= 0:
            raise ValueError("max_events must be at least 1 and window_seconds above 0.")
        self.max_events = max_events
        self.window = window_seconds
        self._clock = clock
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self._events.setdefault(key, deque())
        while q and now - q[0] >= self.window:
            q.popleft()
        return q

    def retry_after(self, key: str) -> int:
        """Seconds to wait before this key may try again, or 0 if it is not blocked."""
        with self._lock:
            now = self._clock()
            q = self._prune(key, now)
            if len(q) < self.max_events:
                if not q:
                    self._events.pop(key, None)
                return 0
            return max(1, math.ceil(self.window - (now - q[0])))

    def record(self, key: str) -> None:
        with self._lock:
            now = self._clock()
            self._prune(key, now).append(now)
            if len(self._events) > _MAX_KEYS:
                for k in [k for k in self._events if not self._prune(k, now)]:
                    del self._events[k]

    def clear(self, key: str) -> None:
        with self._lock:
            self._events.pop(key, None)


def minutes_text(seconds: int) -> str:
    """'1 minute' or '14 minutes', rounded up, for the message shown to the user."""
    m = max(1, math.ceil(seconds / 60))
    return f"{m} minute" + ("" if m == 1 else "s")
