"""Offline document-level ranking evaluation with complete synthetic labels."""
from dataclasses import dataclass
from statistics import mean


@dataclass(frozen=True)
class QueryScore:
    recall_at_k: float
    reciprocal_rank_at_k: float


@dataclass(frozen=True)
class Benchmark:
    scores: dict[str, QueryScore]
    no_relevant_queries: tuple[str, ...]
    macro_recall_at_k: float
    mean_reciprocal_rank_at_k: float


def evaluate(
    judgments: dict[str, set[str]], rankings: dict[str, list[str]], k: int
) -> Benchmark:
    """Score both metrics over the same explicitly answerable query set."""
    if type(k) is not int or k < 1:
        raise ValueError("k must be a positive integer")
    if judgments.keys() != rankings.keys():
        raise ValueError("both runs need the full judged query roster; use [] for misses")
    scores = {}
    excluded = []
    for query, relevant in judgments.items():
        ranking = rankings[query]
        if len(set(ranking)) != len(ranking):
            raise ValueError("duplicate document ID: " + query)
        if not relevant:
            excluded.append(query)
            continue
        matches = [rank for rank, doc in enumerate(ranking[:k], 1) if doc in relevant]
        scores[query] = QueryScore(
            len(matches) / len(relevant), 1 / matches[0] if matches else 0.0
        )
    if not scores:
        raise ValueError("no judged query with a relevant document")
    return Benchmark(
        scores,
        tuple(sorted(excluded)),
        mean(x.recall_at_k for x in scores.values()),
        mean(x.reciprocal_rank_at_k for x in scores.values()),
    )


if __name__ == "__main__":
    judgments = {"booking": {"policy", "exception"}, "receipt": {"receipt"}, "unknown": set()}
    for label, run in {
        "first-result": {"booking": ["policy", "index", "receipt"], "receipt": ["receipt"], "unknown": []},
        "coverage": {"booking": ["index", "policy", "exception"], "receipt": ["index", "receipt"], "unknown": []},
    }.items():
        report = evaluate(judgments, run, 3)
        print(f"{label}: recall@3={report.macro_recall_at_k:.2f} "
              f"MRR@3={report.mean_reciprocal_rank_at_k:.2f} "
              f"scored={len(report.scores)} excluded={len(report.no_relevant_queries)}")
