"""Summarize synthetic incident events from a bounded JSON Lines stream."""
from __future__ import annotations

import argparse
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
import json
import logging
from pathlib import Path
import sys
from typing import Literal, TextIO


Severity = Literal["info", "warning", "critical"]
log = logging.getLogger(__name__)
MAX_LINE_CHARS = 4096
MAX_IDS = 10_000


class InvalidInput(ValueError):
    """A readable API/CLI boundary error; never include the raw input."""


@dataclass(frozen=True)
class IncidentEvent:
    event_id: str
    severity: Severity


def parse_event(raw: str, number: int) -> IncidentEvent:
    try:
        item: object = json.loads(raw)
    except (json.JSONDecodeError, RecursionError) as exc:
        raise InvalidInput(f"line {number}: invalid JSON") from exc
    if not isinstance(item, dict):
        raise InvalidInput(f"line {number}: expected an object")
    event_id = item.get("id")
    if (not isinstance(event_id, str) or not 1 <= len(event_id) <= 80
            or event_id.strip() != event_id):
        raise InvalidInput(f"line {number}: invalid id")
    severity = item.get("severity")
    if severity == "info":
        return IncidentEvent(event_id, "info")
    if severity == "warning":
        return IncidentEvent(event_id, "warning")
    if severity == "critical":
        return IncidentEvent(event_id, "critical")
    raise InvalidInput(f"line {number}: unknown severity")


def read_events(source: TextIO) -> Iterator[IncidentEvent]:
    number = 0
    while True:
        raw = source.readline(MAX_LINE_CHARS + 1)
        if not raw:
            return
        number += 1
        if len(raw) > MAX_LINE_CHARS:
            raise InvalidInput(f"line {number}: exceeds input size limit")
        if raw.strip():
            yield parse_event(raw, number)


def summarize(source: TextIO) -> dict[Severity, int]:
    counts: dict[Severity, int] = {"info": 0, "warning": 0, "critical": 0}
    seen: dict[str, Severity] = {}
    for event in read_events(source):
        previous = seen.get(event.event_id)
        if previous == event.severity:
            continue  # Idempotent replay of the same recognized event.
        if previous is not None:
            raise InvalidInput("conflicting severities for one event id")
        if len(seen) >= MAX_IDS:
            raise InvalidInput("too many distinct events for one run")
        seen[event.event_id] = event.severity
        counts[event.severity] += 1
    return counts


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s", stream=sys.stderr)
    try:
        with args.source.open(encoding="utf-8") as source:
            counts = summarize(source)
    except (OSError, UnicodeError):
        log.error("Could not read a UTF-8 input file.")
        return 2
    except InvalidInput as exc:
        log.error("%s", exc)
        return 2
    print(json.dumps(counts, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
