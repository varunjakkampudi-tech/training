"""Deterministic model/retrieval examples; no model, network, storage or real data."""
from dataclasses import dataclass
from math import exp, hypot, isfinite, log
from typing import Sequence


def negative_log_likelihood(probability: float) -> float:
    if not 0 < probability <= 1:
        raise ValueError("expected a probability in (0,1]")
    return -log(probability)


def attention_scalar(scores: Sequence[float], values: Sequence[float],
                     allowed: Sequence[bool]) -> float:
    """Mix scalar values using already-scaled scores and an explicit mask."""
    if not scores or len(scores) != len(values) or len(scores) != len(allowed):
        raise ValueError("shape mismatch")
    usable = [(s, v) for s, v, a in zip(scores, values, allowed) if a]
    if not usable or any(not isfinite(x) for pair in usable for x in pair):
        raise ValueError("empty mask or invalid input")
    maximum = max(score for score, _ in usable)
    weights = [exp(score - maximum) for score, _ in usable]
    total = sum(weights)  # The largest shifted score contributes exp(0) = 1.
    return sum((w / total) * v for w, (_, v) in zip(weights, usable))


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or len(a) != len(b) or any(not isfinite(x) for seq in (a, b) for x in seq):
        raise ValueError("invalid dimensions or values")
    a_norm, b_norm = hypot(*a), hypot(*b)
    if not a_norm or not b_norm or not isfinite(a_norm) or not isfinite(b_norm):
        raise ValueError("invalid vector norm")
    return max(-1.0, min(1.0, sum((x / a_norm) * (y / b_norm) for x, y in zip(a, b))))


@dataclass(frozen=True)
class Policy:
    source_id: str
    audience: str
    text: str
    vector: tuple[float, ...]


def eligible_context(query: Sequence[float], corpus: Sequence[Policy], *,
                     trusted_audience: str, threshold: float = 0.8) -> Policy | None:
    """Exact top-one baseline, not an authentication or answer generator."""
    if not -1 <= threshold <= 1:
        raise ValueError("invalid threshold")
    # Validate the query even when no eligible policy exists.
    cosine(query, query)
    scored = [
        (cosine(query, item.vector), item) for item in corpus
        if item.audience == trusted_audience
    ]
    if not scored:
        return None
    value, chosen = min(scored, key=lambda row: (-row[0], row[1].source_id))
    return chosen if value >= threshold else None


def lookup_proposal(proposal: object, *, can_lookup: bool) -> str | None:
    """Validate one fictional read-only proposal; never perform the action."""
    if not can_lookup or not isinstance(proposal, dict) or set(proposal) != {"action", "title"}:
        return None
    title = proposal["title"]
    if proposal["action"] != "lookup" or not isinstance(title, str):
        return None
    return title.strip() if title.strip() and len(title) <= 120 else None
