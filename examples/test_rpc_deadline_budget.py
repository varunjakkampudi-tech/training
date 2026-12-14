"""Deterministic RPC budget model. No gRPC runtime or HTTP/2 is used."""
import unittest
from dataclasses import dataclass


@dataclass(frozen=True)
class Result:
    status: str
    downstream_timeout_ms: int
    finished_at_ms: int
    cleaned_up: bool


def quote(
    downstream_work_ms: int, *, cancelled_at_ms: int | None = None
) -> Result:
    """Simulate a read with a 120 ms caller budget and 15 ms reply reserve."""
    forwarded_at = 35
    reserve = 15
    caller_deadline = 120
    downstream_deadline = caller_deadline - reserve
    budget = downstream_deadline - forwarded_at
    if cancelled_at_ms is not None and cancelled_at_ms <= forwarded_at:
        return Result("CANCELLED", 0, cancelled_at_ms, False)

    completed_at = forwarded_at + downstream_work_ms
    first_stop = min(completed_at, downstream_deadline)
    # The simplified model treats cancellation/expiry at completion as a stop.
    if cancelled_at_ms is not None and cancelled_at_ms <= first_stop:
        return Result("CANCELLED", budget, cancelled_at_ms, True)
    if completed_at >= downstream_deadline:
        return Result("DEADLINE_EXCEEDED", budget, downstream_deadline, True)
    return Result("OK", budget, completed_at, True)


class DeadlineBudgetTests(unittest.TestCase):
    def test_reads_finish_within_remaining_budget(self) -> None:
        self.assertEqual(quote(40), Result("OK", 70, 75, True))

    def test_slow_read_stops_before_caller_deadline(self) -> None:
        self.assertEqual(quote(90), Result("DEADLINE_EXCEEDED", 70, 105, True))

    def test_cancel_running_read_and_cleanup(self) -> None:
        self.assertEqual(
            quote(90, cancelled_at_ms=50), Result("CANCELLED", 70, 50, True)
        )

    def test_cancel_before_forwarding_opens_no_downstream_work(self) -> None:
        self.assertEqual(
            quote(40, cancelled_at_ms=12), Result("CANCELLED", 0, 12, False)
        )

    def test_cancel_after_result_does_not_rewrite_it(self) -> None:
        self.assertEqual(quote(40, cancelled_at_ms=90), Result("OK", 70, 75, True))


if __name__ == "__main__":
    unittest.main()
