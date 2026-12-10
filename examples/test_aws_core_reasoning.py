"""Run with Python's unittest discovery; no network or dependencies."""

import unittest

from aws_core_reasoning import (
    apply_once,
    capacity_after_one_loss,
    evaluate_alarm,
    lost_write_window,
    unexpired_ttl,
)


class CoreReasoning(unittest.TestCase):
    def test_capacity_uses_the_worst_single_loss(self):
        self.assertEqual(capacity_after_one_loss((30, 30)), 30)
        self.assertEqual(capacity_after_one_loss((30, 30, 30)), 60)
        self.assertEqual(capacity_after_one_loss((15, 25, 40)), 40)

    def test_snapshot_gives_a_known_valid_recovery_point(self):
        self.assertEqual(lost_write_window(10 * 60, 10 * 60 + 27), 27)
        with self.assertRaises(ValueError):
            lost_write_window(11 * 60, 10 * 60 + 27)

    def test_resolver_uses_remaining_not_original_ttl(self):
        self.assertEqual(unexpired_ttl(60, 20), 40)
        self.assertEqual(unexpired_ttl(60, 65), 0)

    def test_alarm_distinguishes_missing_telemetry_from_a_good_sample(self):
        complete = (True, False, True, False, True)
        missing = (True, False, True, False, None)
        self.assertEqual(evaluate_alarm(complete, 3, "missing"), "ALARM")
        self.assertEqual(evaluate_alarm(missing, 3, "breaching"), "ALARM")
        self.assertEqual(evaluate_alarm(missing, 3, "notBreaching"), "OK")
        self.assertEqual(evaluate_alarm(missing, 3, "missing"), "INSUFFICIENT_DATA")

    def test_lost_acknowledgment_does_not_duplicate_an_effect(self):
        ledger = {}
        self.assertEqual(apply_once(ledger, "order-1", 12), 12)
        self.assertEqual(apply_once(ledger, "order-1", 99), 12)
        self.assertEqual(ledger, {"order-1": 12})
