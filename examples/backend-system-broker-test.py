"""Run: python -B examples/backend-system-broker-test.py"""
from contextlib import closing
import importlib
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

lab = importlib.import_module("backend-system-broker")


class BrokerRecovery(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.queue = Path(self.temp.name) / "queue.sqlite"
        self.inbox = Path(self.temp.name) / "inbox.sqlite"
        lab.initialize(self.queue, self.inbox)
        self.assertTrue(lab.publish(self.queue, "event-1", "ticket-1", 0))

    def state(self):
        with closing(sqlite3.connect(self.queue)) as db:
            return db.execute("""select state,attempts,redrives,reason
                                 from delivery where event_id='event-1'""").fetchone()

    def effects(self):
        with closing(sqlite3.connect(self.inbox)) as db:
            return db.execute("select coalesce(sum(notifications),0) from projection").fetchone()[0]

    def test_lease_fences_stale_ack_at_exact_boundary(self):
        event, old, _ = lab.claim(self.queue, 0)
        self.assertIsNone(lab.claim(self.queue, 4))
        self.assertFalse(lab.settle(self.queue, event, old, 5, "ack"))
        _, fresh, _ = lab.claim(self.queue, 5)
        self.assertGreater(fresh, old)
        self.assertFalse(lab.settle(self.queue, event, old, 5, "transient"))
        self.assertTrue(lab.settle(self.queue, event, fresh, 5, "ack"))
        self.assertEqual(self.state(), ("acked", 2, 0, None))

    def test_backward_clock_cannot_acknowledge_or_replay(self):
        event, old, _ = lab.claim(self.queue, 10)
        self.assertIsNone(lab.claim(self.queue, 14))
        for action in (
            lambda: lab.settle(self.queue, event, old, 0, "ack"),
            lambda: lab.claim(self.queue, 9),
            lambda: lab.publish(self.queue, "event-2", "ticket-2", 13),
            lambda: lab.redrive(self.queue, event, 13),
        ):
            with self.assertRaisesRegex(ValueError, "cannot move backward"):
                action()
        self.assertEqual(self.state(), ("leased", 1, 0, None))
        self.assertFalse(lab.settle(self.queue, event, old, 15, "ack"))

    def test_terminal_tick_has_no_unobservable_deadlines(self):
        boundary = lab.LAST_CLAIM
        self.assertTrue(lab.publish(self.queue, "event-2", "ticket-2", boundary))
        event, old, _ = lab.claim(self.queue, boundary)
        self.assertEqual(event, "event-1")
        self.assertIsNone(lab.claim(self.queue, boundary + 1))
        self.assertEqual(self.state(), ("leased", 1, 0, None))
        with closing(sqlite3.connect(self.queue)) as db:
            self.assertEqual(db.execute("select state,reason from delivery where event_id='event-2'")
                             .fetchone(), ("dead", "fixture-time-exhausted"))
        with self.assertRaisesRegex(ValueError, "not enough logical time"):
            lab.redrive(self.queue, "event-2", boundary + 1)
        self.assertIsNone(lab.claim(self.queue, lab.MAX_CLOCK))
        self.assertFalse(lab.settle(self.queue, event, old, lab.MAX_CLOCK, "ack"))
        self.assertEqual(self.state(), ("dead", 1, 0, "lease-expired-outcome-unknown"))

    def test_real_worker_exit_after_commit_recovers_single_effect(self):
        program = """import importlib, os, pathlib, sys
m = importlib.import_module('backend-system-broker')
queue, inbox = map(pathlib.Path, sys.argv[1:])
event, token, payload = m.claim(queue, 0)
assert m.apply_effect(inbox, event, payload)
os._exit(71)
"""
        child = subprocess.run(
            [sys.executable, "-B", "-c", program, str(self.queue), str(self.inbox)],
            cwd=Path(__file__).resolve().parent, timeout=10, check=False,
        )
        self.assertEqual(child.returncode, 71)
        self.assertEqual(self.effects(), 1)
        self.assertEqual(self.state(), ("leased", 1, 0, None))
        event, token, payload = lab.claim(self.queue, 5)
        self.assertFalse(lab.apply_effect(self.inbox, event, payload))
        self.assertTrue(lab.settle(self.queue, event, token, 5, "ack"))
        self.assertEqual(self.effects(), 1)
        self.assertEqual(self.state(), ("acked", 2, 0, None))

    def test_mid_transaction_effect_failure_does_not_leave_receipt(self):
        event, _, payload = lab.claim(self.queue, 0)
        with closing(sqlite3.connect(self.inbox)) as db, db:
            db.execute("""CREATE TRIGGER reject_projection BEFORE INSERT ON projection
                       BEGIN SELECT RAISE(ABORT, 'temporary projection failure'); END""")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "temporary projection failure"):
            lab.apply_effect(self.inbox, event, payload)
        with closing(sqlite3.connect(self.inbox)) as db, db:
            self.assertEqual(db.execute("select count(*) from receipt").fetchone()[0], 0)
            db.execute("DROP TRIGGER reject_projection")
        self.assertTrue(lab.apply_effect(self.inbox, event, payload))
        self.assertEqual(self.effects(), 1)

    def test_transient_backoff_and_permanent_poison(self):
        for now, next_due in ((0, 1), (1, 3), (3, None)):
            event, token, _ = lab.claim(self.queue, now)
            self.assertTrue(lab.settle(self.queue, event, token, now, "transient"))
            if next_due is not None:
                self.assertIsNone(lab.claim(self.queue, next_due - 1))
        self.assertEqual(self.state(), ("dead", 3, 0, "retry-budget-exhausted"))
        self.assertTrue(lab.publish(self.queue, "poison", "ticket-2", 3))
        event, token, _ = lab.claim(self.queue, 3)
        self.assertTrue(lab.settle(self.queue, event, token, 3, "permanent"))
        with closing(sqlite3.connect(self.queue)) as db:
            self.assertEqual(db.execute("select attempts,reason from delivery where event_id='poison'")
                             .fetchone(), (1, "permanent"))
        self.assertIsNone(lab.claim(self.queue, 30))

    def test_expired_last_lease_is_ambiguous_then_audited_redrive(self):
        self.assertFalse(lab.redrive(self.queue, "event-1", 0))
        for now in (0, 5, 10):
            event, token, payload = lab.claim(self.queue, now)
        self.assertTrue(lab.apply_effect(self.inbox, event, payload))
        self.assertIsNone(lab.claim(self.queue, 15))
        self.assertEqual(self.state(), ("dead", 3, 0, "lease-expired-outcome-unknown"))
        self.assertTrue(lab.redrive(self.queue, event, 16))
        self.assertFalse(lab.redrive(self.queue, event, 16))
        event, fresh, replay = lab.claim(self.queue, 16)
        self.assertGreater(fresh, token)
        self.assertEqual(payload, replay)
        self.assertFalse(lab.apply_effect(self.inbox, event, replay))
        self.assertTrue(lab.settle(self.queue, event, fresh, 16, "permanent"))
        self.assertFalse(lab.redrive(self.queue, event, 17))
        self.assertEqual(self.effects(), 1)
        with closing(sqlite3.connect(self.queue)) as db:
            self.assertEqual(db.execute("select * from replay_audit").fetchall(), [(event, 1, 16)])

    def test_immutable_identity_and_bounded_storage(self):
        self.assertFalse(lab.publish(self.queue, "event-1", "ticket-1", 0))
        with self.assertRaises(lab.IdentityConflict):
            lab.publish(self.queue, "event-1", "different", 0)
        event, _, payload = lab.claim(self.queue, 0)
        self.assertTrue(lab.apply_effect(self.inbox, event, payload))
        with self.assertRaises(lab.IdentityConflict):
            lab.apply_effect(self.inbox, event, payload.replace("ticket-1", "different"))
        for i in range(2, lab.MAX_ROWS + 1):
            self.assertTrue(lab.publish(self.queue, f"event-{i}", "ticket-1", 0))
        with self.assertRaises(OverflowError):
            lab.publish(self.queue, "overflow", "ticket-1", 0)
        self.assertEqual(self.effects(), 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
