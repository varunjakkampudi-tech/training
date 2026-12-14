"""Offline retry-storm model with deterministic integer time."""
import unittest


class RetryBudget:
    def __init__(self, capacity=3):
        self.capacity = capacity
        self.tokens = capacity

    def record_first_success(self):
        self.tokens = min(self.capacity, self.tokens + 1)

    def consume(self):
        if self.tokens == 0:
            return False
        self.tokens -= 1
        return True


def request(budget, outcomes, *, deadline_ms=65, delay_ms=20, attempt_ms=20):
    """Model one already-admitted request; first attempts do not spend retry tokens."""
    elapsed = 0
    attempts = 0
    for success in outcomes[:3]:
        elapsed += attempt_ms + (delay_ms if attempts else 0)
        if elapsed > deadline_ms:
            return attempts, "deadline"
        if attempts and not budget.consume():
            return attempts, "budget"
        attempts += 1
        if success:
            if attempts == 1:
                budget.record_first_success()
            return attempts, "success"
    return attempts, "failed"


class SharedRetryBudgetTest(unittest.TestCase):
    def test_ten_failed_requests_do_not_each_get_a_retry(self):
        budget = RetryBudget()
        results = [request(budget, [False, False, False]) for _ in range(10)]
        self.assertEqual(sum(n for n, _ in results), 13)
        self.assertEqual(results.count((1, "budget")), 7)
        self.assertEqual(budget.tokens, 0)

    def test_deadline_and_recovery_are_separate(self):
        budget = RetryBudget()
        self.assertEqual(request(budget, [False, True], deadline_ms=59), (1, "deadline"))
        self.assertEqual(budget.tokens, 3)
        for _ in range(3):
            self.assertTrue(budget.consume())
        self.assertEqual(request(budget, [True]), (1, "success"))
        self.assertEqual(request(budget, [False, True]), (2, "success"))
        self.assertEqual(budget.tokens, 0)

    def test_initial_success_credit_capped(self):
        budget = RetryBudget()
        for _ in range(10):
            request(budget, [True])
        self.assertEqual(budget.tokens, 3)


if __name__ == "__main__":
    unittest.main()
