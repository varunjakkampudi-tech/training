"""Synthetic equal-window model, not a production failover test."""
import unittest


def served_windows(primary_down, standby_down, *, standby_capacity=10, routing_down=()):
    """Count windows that can serve all 10 demand units."""
    return sum(
        window not in routing_down
        and (window not in primary_down
             or (window not in standby_down and standby_capacity >= 10))
        for window in range(100)
    )


def serial_windows(first_down, second_down):
    """Count windows when both hard dependencies are available."""
    return sum(
        window not in first_down and window not in second_down
        for window in range(100)
    )


class FailureDomainTest(unittest.TestCase):
    def test_equal_marginals_do_not_determine_end_to_end_availability(self):
        primary, shared, disjoint = {9}, {9}, {10}
        self.assertEqual([100 - len(outage) for outage in (primary, shared, disjoint)],
                         [99, 99, 99])
        self.assertEqual(served_windows(primary, shared), 99)
        self.assertEqual(served_windows(primary, disjoint), 100)
        self.assertEqual(serial_windows(primary, shared), 99)
        self.assertEqual(serial_windows(primary, disjoint), 98)

    def test_redundancy_requires_capacity_and_routing(self):
        primary, standby = {9}, {10}
        self.assertEqual(served_windows(primary, standby, standby_capacity=9), 99)
        self.assertEqual(served_windows(primary, standby, standby_capacity=10), 100)
        self.assertEqual(served_windows(primary, standby, routing_down={42}), 99)
