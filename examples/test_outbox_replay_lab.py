import unittest

from outbox_replay_lab import run_lab


class OutboxReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.proof = run_lab()

    def test_producer_commit_binds_business_write_and_outbox(self):
        self.assertEqual(self.proof["producer_exit_before_commit"], {
            "tickets": 0, "outbox": 0, "acknowledged": 0, "inbox": 0, "projected_total": 0,
        })
        self.assertEqual(self.proof["producer_commit"], {
            "tickets": 1, "outbox": 1, "acknowledged": 0, "inbox": 0, "projected_total": 0,
        })

    def test_precommit_consumer_crash_rolls_back_receipt_and_effect_together(self):
        self.assertEqual(self.proof["consumer_exit_before_commit"], self.proof["producer_commit"])

    def test_postcommit_crash_replays_without_double_effect(self):
        self.assertEqual(self.proof["consumer_exit_after_commit"], {
            "tickets": 1, "outbox": 1, "acknowledged": 0, "inbox": 1, "projected_total": 1,
        })
        self.assertEqual(self.proof["replay"], "duplicate")
        self.assertEqual(self.proof["after_ack"], {
            "tickets": 1, "outbox": 1, "acknowledged": 1, "inbox": 1, "projected_total": 1,
        })
        self.assertTrue(self.proof["scratch_removed"])

    def test_same_id_with_changed_payload_cannot_change_projection(self):
        self.assertEqual(self.proof["conflicting_id_rejected"], self.proof["after_ack"])
