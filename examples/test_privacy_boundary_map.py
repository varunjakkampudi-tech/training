import unittest

from privacy_boundary_map import FIELDS, project


class PrivacyBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.receipt = {
            "order_ref": "example-order-7",
            "delivery_email": "sample@example.invalid",
            "delivery_state": "queued",
            "result_code": "accepted",
            "payment_token": "synthetic-token",
            "new_debug_note": "synthetic-unknown-value",
        }

    def test_each_destination_gets_its_own_exact_payload(self):
        expected = {
            "mailer": {"delivery_email": "sample@example.invalid"},
            "support": {"order_ref": "example-order-7", "delivery_state": "queued"},
            "metrics": {"result_code": "accepted"},
        }
        for destination, payload in expected.items():
            with self.subTest(destination=destination):
                self.assertEqual(project(self.receipt, destination), payload)

    def test_classified_but_unneeded_and_new_fields_never_cross(self):
        for destination in ("mailer", "support", "metrics"):
            with self.subTest(destination=destination):
                payload = project(self.receipt, destination)
                self.assertNotIn("payment_token", payload)
                self.assertNotIn("new_debug_note", payload)
        self.assertIn("payment_token", FIELDS)
        self.assertIn("payment_token", self.receipt)

    def test_missing_fields_are_not_filled_from_other_data(self):
        self.assertEqual(project({"order_ref": "example-order-7"}, "mailer"), {})

    def test_unknown_destination_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "unknown fixture destination"):
            project(self.receipt, "new-exporter")
