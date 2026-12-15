"""Synthetic aligned counter deltas; not a PromQL evaluator."""

import unittest


def observed_increase(samples):
    return sum(after - before if after >= before else after
               for before, after in zip(samples, samples[1:]))


def observed_total(series):
    return sum(observed_increase(samples) for samples in series)


class CounterResetOrderTest(unittest.TestCase):
    def test_busy_replica_can_mask_a_reset_in_an_aggregated_counter(self):
        series = ((100, 120, 4, 14), (100, 130, 270, 300))
        self.assertEqual(tuple(map(observed_increase, series)), (34, 200))
        self.assertEqual(observed_total(series), 234)
        combined = tuple(map(sum, zip(*series)))
        self.assertEqual(combined, (200, 250, 274, 314))
        self.assertEqual(observed_increase(combined), 114)

    def test_aggregation_order_agrees_without_resets(self):
        series = ((100, 120, 124, 134), (100, 130, 270, 300))
        self.assertEqual(observed_total(series), 234)
        self.assertEqual(observed_increase(tuple(map(sum, zip(*series)))), 234)


if __name__ == "__main__":
    unittest.main()
