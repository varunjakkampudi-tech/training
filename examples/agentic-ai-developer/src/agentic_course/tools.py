"""A bounded, read-only LangChain tool over a fixed synthetic corpus."""
from __future__ import annotations

from dataclasses import dataclass
import json
import re
from typing import Any

from langchain_core.tools import tool

MAX_QUERY_CHARS = 180
MAX_RESULTS = 2
MAX_RESULT_BYTES = 1200
MAX_TOOL_CALLS = 1
ALLOWED_TOOL_NAMES = frozenset({"lookup_synthetic_handbook"})

# Synthetic course fixture: no user data, filesystem access, network, or writes.
HANDBOOK = (
    {
        "id": "lib-hours-v1",
        "title": "Fictional library hours",
        "text": "The fictional Maple Street Library is open from 09:00 to 17:00 Monday through Friday.",
        "terms": frozenset({"fictional", "maple", "street", "library", "open", "hours", "weekday", "monday", "friday", "schedule", "time"}),
    },
    {
        "id": "lib-loans-v1",
        "title": "Fictional loan period",
        "text": "A fictional library loan lasts 21 days. One renewal adds 14 days when no other reader has reserved the item.",
        "terms": frozenset({"loan", "borrow", "borrowed", "period", "days", "renew", "renewal", "reserve", "reserved", "item"}),
    },
    {
        "id": "lib-access-v1",
        "title": "Fictional accessible services",
        "text": "The fictional library offers large-print notices and a step-free entrance at its main desk.",
        "terms": frozenset({"accessible", "accessibility", "large", "print", "step", "free", "entrance", "desk", "disability"}),
    },
    {
        "id": "lib-device-v1",
        "title": "Fictional device lending",
        "text": "The fictional library lends two tablets for use inside the reading room; devices are not available for take-home borrowing.",
        "terms": frozenset({"tablet", "tablets", "device", "devices", "borrow", "lend", "reading", "room", "take", "home"}),
    },
)

STOP_WORDS = frozenset({
    "a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in",
    "is", "it", "me", "my", "of", "on", "please", "tell", "the", "to", "what",
    "when", "where", "which", "who", "with",
})


def _terms(value: str) -> frozenset[str]:
    return frozenset(word for word in re.findall(r"[a-z0-9]+", value.casefold()) if word not in STOP_WORDS)


def _lookup(query: str, limit: int) -> list[dict[str, str]]:
    if not isinstance(query, str) or not query.strip():
        raise ValueError("query must be non-empty text")
    if len(query) > MAX_QUERY_CHARS:
        raise ValueError(f"query exceeds {MAX_QUERY_CHARS} characters")
    if type(limit) is not int or not 1 <= limit <= MAX_RESULTS:
        raise ValueError(f"limit must be an integer from 1 to {MAX_RESULTS}")
    query_terms = _terms(query)
    ranked: list[tuple[int, int, dict[str, str]]] = []
    for index, row in enumerate(HANDBOOK):
        score = len(query_terms & row["terms"])
        if score:
            ranked.append((score, -index, {"id": row["id"], "title": row["title"], "text": row["text"]}))
    ranked.sort(reverse=True)
    return [row for _, _, row in ranked[:limit]]


@tool
def lookup_synthetic_handbook(query: str) -> str:
    """Read at most two matching entries from the fixed synthetic library handbook."""
    hits = _lookup(query, MAX_RESULTS)
    payload = json.dumps({"hits": hits}, ensure_ascii=False, separators=(",", ":"))
    if len(payload.encode("utf-8")) > MAX_RESULT_BYTES:
        raise ValueError("serialized result exceeds the byte budget")
    return payload


@dataclass(frozen=True)
class ToolPolicy:
    """Application-owned permission and call limits for one graph run."""

    allowed_names: frozenset[str] = ALLOWED_TOOL_NAMES
    max_calls: int = MAX_TOOL_CALLS


def call_read_only_tool(name: str, query: str, calls_used: int, policy: ToolPolicy = ToolPolicy()) -> tuple[str, int]:
    """Dispatch only an allowlisted read; reject before invocation if over budget."""
    if name not in policy.allowed_names or name not in ALLOWED_TOOL_NAMES:
        raise PermissionError(f"tool is not allowlisted: {name}")
    if type(calls_used) is not int or calls_used < 0 or calls_used >= policy.max_calls:
        raise RuntimeError("read-only tool-call budget exhausted")
    # Revalidate at the dispatch boundary; a model proposal is never authorization.
    if not isinstance(query, str) or not query.strip() or len(query) > MAX_QUERY_CHARS:
        raise ValueError("query is empty or exceeds the query budget")
    result = lookup_synthetic_handbook.invoke({"query": query})
    return str(result), calls_used + 1