"""Synthetic per-instance cumulative bucket deltas; no Prometheus server."""
import unittest


def within_threshold(instance_counts):
    """Combine aligned numerator/denominator deltas before division."""
    good = sum(row[0] for row in instance_counts)
    total = sum(row[1] for row in instance_counts)
    return good / total if total else None


class LatencySloTest(unittest.TestCase):
    def test_pool_counts_before_dividing(self):
        counts = [(990, 1000), (0, 10)]
        self.assertAlmostEqual(within_threshold(counts), 990 / 1010)
        self.assertLess(within_threshold(counts), 0.99)

    def test_no_observations_is_unknown(self):
        self.assertIsNone(within_threshold([(0, 0)]))


if __name__ == "__main__":
    unittest.main()
