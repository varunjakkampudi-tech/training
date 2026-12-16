"""Deterministic offline evaluation for the synthetic handbook graph."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from .graph import build_graph, invoke_question

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATASET = PROJECT_ROOT / "data" / "eval.json"


def evaluate(dataset: list[dict[str, Any]]) -> dict[str, Any]:
    graph = build_graph()
    records: list[dict[str, Any]] = []
    retrieval_correct = 0
    citation_correct = 0
    abstention_correct = 0
    supported_count = 0
    unsupported_count = 0
    answered_count = 0
    for index, case in enumerate(dataset):
        result = invoke_question(graph, case["question"], f"eval-{index}-{case['id']}")
        expected_id = case.get("expected_source")
        supported = expected_id is not None
        supported_count += int(supported)
        unsupported_count += int(not supported)
        citations = result.get("citations", [])
        has_answer = bool(citations and result.get("answer"))
        answered_count += int(has_answer)
        retrieved_ids = {item["id"] for item in result.get("evidence", [])}
        retrieval_ok = (expected_id in retrieved_ids) if supported else not retrieved_ids
        citation_ok = (expected_id in citations) if supported else not citations
        abstention_ok = (not has_answer) if not supported else True
        retrieval_correct += int(retrieval_ok and supported)
        citation_correct += int(citation_ok)
        abstention_correct += int(abstention_ok and not supported)
        records.append({
            "id": case["id"],
            "expected_source": expected_id,
            "retrieved_sources": sorted(retrieved_ids),
            "citations": citations,
            "retrieval_correct": retrieval_ok,
            "citation_correct": citation_ok,
            "abstention_correct": abstention_ok,
            "tool_calls": result.get("tool_calls", 0),
        })
    count = len(dataset)
    return {
        "dataset_cases": count,
        "metrics": {
            "retrieval_recall": retrieval_correct / supported_count if supported_count else 0.0,
            "citation_accuracy": citation_correct / count if count else 0.0,
            "abstention_accuracy": abstention_correct / unsupported_count if unsupported_count else 0.0,
            "answer_coverage": answered_count / count if count else 0.0,
            "supported_cases": supported_count,
            "unsupported_cases": unsupported_count,
            "max_tool_calls_per_case": max((row["tool_calls"] for row in records), default=0),
        },
        "cases": records,
        "scope": "Synthetic deterministic fixture only; no LLM, provider, user data, or production quality claim.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--output", type=Path, help="Optional local JSON output file; defaults to stdout.")
    args = parser.parse_args()
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    report = json.dumps(evaluate(dataset), indent=2, ensure_ascii=False) + "\n"
    if args.output:
        args.output.write_text(report, encoding="utf-8")
    else:
        print(report, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())