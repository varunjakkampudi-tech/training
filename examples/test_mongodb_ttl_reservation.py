"""Deterministic reservation-policy model; never connects to MongoDB."""

from datetime import datetime, timedelta, timezone
import unittest


def visible_holds(stored_holds, now):
    """A displayed hold needs a well-formed future deadline."""
    return [
        hold["name"] for hold in stored_holds
        if isinstance(deadline := hold.get("expiresAt"), datetime)
        and deadline.utcoffset() is not None and deadline > now
    ]


class HoldExpiryTests(unittest.TestCase):
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)

    def test_expired_hold_can_be_stored_but_must_not_block_inventory(self):
        rows = [{"name": "stale", "expiresAt": self.now - timedelta(seconds=1)},
                {"name": "held", "expiresAt": self.now + timedelta(seconds=1)}]
        self.assertEqual(visible_holds(rows, self.now), ["held"])
        self.assertEqual(len(rows), 2)

    def test_equal_deadline_is_expired(self):
        self.assertEqual(visible_holds([{"name": "equal", "expiresAt": self.now}], self.now), [])

    def test_old_missing_and_malformed_records_never_count_as_a_hold(self):
        rows = [{"name": "missing"}, {"name": "text", "expiresAt": self.now.isoformat()},
                {"name": "naive", "expiresAt": self.now.replace(tzinfo=None)}]
        self.assertEqual(visible_holds(rows, self.now), [])

    def test_equivalent_offset_obeys_boundary(self):
        equal = self.now.astimezone(timezone(timedelta(hours=5, minutes=30)))
        self.assertEqual(visible_holds([{"name": "equal", "expiresAt": equal}], self.now), [])
