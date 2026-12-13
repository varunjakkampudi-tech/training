"""Illustrate recommendation arbitration, not the full Kubernetes controller."""
import unittest


def select_recommendation(current, proposals):
    """Choose between already-computed per-metric replica counts or failures."""
    if current < 1:
        raise ValueError("the fixture requires an active workload")
    if any(result is not None and result < 1 for result in proposals):
        raise ValueError("the fixture requires positive replica recommendations")

    valid = [result for result in proposals if result is not None]
    if not valid:
        return current, "no-valid-metric"

    largest = max(valid)
    if largest > current:
        return largest, "scale-up-candidate"
    if largest < current:
        if len(valid) < len(proposals):
            return current, "downscale-blocked-by-metric-error"
        return largest, "scale-down-candidate"
    return current, "already-at-recommendation"


class AutoscalerMetricFailureTest(unittest.TestCase):
    def test_metrics_adapter_outage_does_not_remove_capacity(self):
        # CPU says three replicas, but the queue metrics adapter times out.
        self.assertEqual(
            select_recommendation(6, (3, None)),
            (6, "downscale-blocked-by-metric-error"),
        )

    def test_valid_cpu_can_still_recommend_growth(self):
        self.assertEqual(select_recommendation(6, (9, None)), (9, "scale-up-candidate"))

    def test_largest_valid_recommendation_on_adapter_recovery(self):
        self.assertEqual(select_recommendation(6, (3, 5)), (5, "scale-down-candidate"))
        self.assertEqual(select_recommendation(6, (5, 3)), (5, "scale-down-candidate"))

    def test_all_metrics_fail(self):
        self.assertEqual(select_recommendation(6, (None, None)), (6, "no-valid-metric"))
        self.assertEqual(select_recommendation(6, ()), (6, "no-valid-metric"))

    def test_largest_valid_recommendation_can_hold_capacity(self):
        self.assertEqual(select_recommendation(6, (3, 6)), (6, "already-at-recommendation"))

    def test_invalid_fixture_recommendation_is_not_an_adapter_error(self):
        with self.assertRaises(ValueError):
            select_recommendation(6, (0, 3))


if __name__ == "__main__":
    unittest.main()
