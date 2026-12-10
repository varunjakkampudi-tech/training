"""Offline reasoning fixtures; not AWS clients or managed-service simulators."""


def capacity_after_one_loss(capacities: tuple[int, ...]) -> int:
    """Assume independent failure domains with one service unit in each."""
    return sum(capacities) - max(capacities, default=0)


def lost_write_window(last_usable_snapshot: int, failure_time: int) -> int:
    """Times are integer minutes on the same clock, with a known-good snapshot."""
    if last_usable_snapshot > failure_time:
        raise ValueError("snapshot is newer than failure")
    return failure_time - last_usable_snapshot


def unexpired_ttl(ttl: int, elapsed: int) -> int:
    """One recursive resolver, no stale-answer extension."""
    return max(0, ttl - elapsed)


def evaluate_alarm(samples: tuple[bool | None, ...], required: int, missing: str) -> str:
    """Evaluate only this paper window; CloudWatch can retrieve extra datapoints."""
    if missing not in {"breaching", "notBreaching", "missing"}:
        raise ValueError("unknown missing-data policy")
    breached = samples.count(True)
    absent = samples.count(None)
    if breached >= required:
        return "ALARM"
    if breached + absent < required or missing == "notBreaching":
        return "OK"
    if missing == "breaching":
        return "ALARM"
    return "INSUFFICIENT_DATA"


def apply_once(ledger: dict[str, int], event_id: str, result: int) -> int:
    """One in-memory process. Durable workers need an atomic effect and key record."""
    return ledger.setdefault(event_id, result)
