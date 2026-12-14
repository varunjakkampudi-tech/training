"""Compare intentionally overlapping and disjoint evaluation for synthetic tickets."""

from collections import Counter, defaultdict
from dataclasses import dataclass
import unittest


@dataclass(frozen=True)
class Message:
    ticket: int
    signal: int
    needs_review: int


# Each fictional ticket has two labeled messages; the label is shared within
# the ticket. Flip one signal for each class within each four-ticket block.
MESSAGES = tuple(
    Message(ticket, (ticket % 2) ^ int(row == 0 and ticket % 4 < 2), ticket % 2)
    for ticket in range(8)
    for row in range(2)
)


def ticket_ids(rows):
    return {row.ticket for row in rows}


def require_new_tickets(training, holdout):
    """Fail closed before scoring the new-ticket benchmark."""
    overlap = ticket_ids(training) & ticket_ids(holdout)
    if overlap:
        raise ValueError(f"Tickets in both splits: {sorted(overlap)}")


def majority(labels):
    counts = Counter(labels)
    if not counts:
        raise ValueError("Cannot fit on an empty label collection")
    return min(counts, key=lambda label: (-counts[label], label))


def fit_lookup(training, feature):
    by_key = defaultdict(list)
    for row in training:
        by_key[feature(row)].append(row.needs_review)
    learned = {key: majority(labels) for key, labels in by_key.items()}
    fallback = majority(row.needs_review for row in training)
    return lambda row: learned.get(feature(row), fallback)


def correct_counts(training, holdout):
    """Fit each rule on training labels only, then score untouched rows."""
    default = majority(row.needs_review for row in training)
    ticket_rule = fit_lookup(training, lambda row: row.ticket)
    signal_rule = fit_lookup(training, lambda row: row.signal)
    return tuple(
        sum(rule(row) == row.needs_review for row in holdout)
        for rule in (lambda _: default, ticket_rule, signal_rule)
    )


class GroupedHoldoutTest(unittest.TestCase):
    def test_row_split_misleads_new_ticket_evaluation(self):
        training, holdout = MESSAGES[::2], MESSAGES[1::2]
        with self.assertRaisesRegex(ValueError, "Tickets in both splits"):
            require_new_tickets(training, holdout)
        # Score only to illustrate why the invalid evaluation looks great.
        self.assertEqual(len(holdout), 8)
        self.assertEqual(correct_counts(training, holdout)[:2], (4, 8))

    def test_grouped_holdout_exposes_memorizer_and_recovers_a_signal(self):
        training, holdout = MESSAGES[:8], MESSAGES[8:]
        require_new_tickets(training, holdout)
        self.assertEqual(len(ticket_ids(holdout)), 4)
        self.assertEqual(len(holdout), 8)
        self.assertEqual(correct_counts(training, holdout), (4, 4, 6))


if __name__ == "__main__":
    unittest.main()
