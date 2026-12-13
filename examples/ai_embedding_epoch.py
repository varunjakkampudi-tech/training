"""Exact in-memory ranking with two fictional, equal-width embedding spaces."""
from dataclasses import dataclass
from math import hypot


@dataclass(frozen=True)
class Embedded:
    space: str
    values: tuple[float, float]


@dataclass(frozen=True)
class Document:
    key: str
    vector: Embedded


def best_match(query: Embedded, documents: tuple[Document, ...]) -> str:
    if not documents:
        raise ValueError("no documents")
    if len(query.values) != 2 or any(len(row.vector.values) != 2 for row in documents):
        raise ValueError("unexpected vector width")
    if any(row.vector.space != query.space for row in documents):
        raise ValueError("incompatible embedding space")

    def score(row: Document) -> float:
        a, b = query.values
        x, y = row.vector.values
        return (a * x + b * y) / (hypot(a, b) * hypot(x, y))

    return max(documents, key=score).key


OLD = (
    Document("returns", Embedded("v1", (1, 0))),
    Document("hours", Embedded("v1", (0, 1))),
)
NEW = (
    Document("returns", Embedded("v2", (0, 1))),
    Document("hours", Embedded("v2", (1, 0))),
)
OLD_QUERY = Embedded("v1", (1, 0))
NEW_QUERY = Embedded("v2", (0, 1))


if __name__ == "__main__":
    print("v1 query + v1 index:", best_match(OLD_QUERY, OLD))
    print("v2 query + v2 index:", best_match(NEW_QUERY, NEW))
    try:
        result = best_match(NEW_QUERY, OLD)
    except ValueError as error:
        print("v2 query + v1 index:", error)
    else:
        raise AssertionError(f"unexpected mixed-space result: {result}")
