"""Deterministic recovery drill; all times are minutes on a synthetic clock."""

import unittest
from dataclasses import dataclass


@dataclass(frozen=True)
class Recovery:
    loss_minutes: int
    outage_minutes: int | None


def run_drill(
    snapshot_minute: int,
    journal: dict[int, int],
    *,
    interrupted: int,
    restored: int,
    validated: int | None,
    reopened: int | None,
) -> Recovery:
    """Replay only the verified continuous prefix after synthetic snapshot #100."""
    if not snapshot_minute <= interrupted <= restored:
        raise ValueError("snapshot, interruption and restore must be ordered")
    if validated is not None and validated < restored:
        raise ValueError("cannot validate before restore")
    if reopened is not None and (validated is None or reopened < validated):
        raise ValueError("cannot reopen before validation")
    recovered_minute = snapshot_minute
    for _, minute in sorted(journal.items()):
        if minute < snapshot_minute or minute >= interrupted:
            raise ValueError("journal record outside the pre-outage window")
    sequence = 101
    while sequence in journal:
        minute = journal[sequence]
        if minute < recovered_minute:
            raise ValueError("journal time moved backward")
        recovered_minute = minute
        sequence += 1
    return Recovery(
        interrupted - recovered_minute,
        None if reopened is None else reopened - interrupted,
    )


class RecoveryBudgetTest(unittest.TestCase):
    def drill(self, journal, *, validated=112, reopened=113):
        return run_drill(
            80, journal, interrupted=100, restored=108,
            validated=validated, reopened=reopened,
        )

    def test_fresh_backup_passes_rpo_but_cutover_misses_rto(self):
        result = self.drill({101: 88, 102: 98})
        self.assertLessEqual(result.loss_minutes, 5)
        self.assertGreater(result.outage_minutes, 10)
        self.assertEqual(result, Recovery(2, 13))

    def test_later_record_does_not_bridge_a_missing_predecessor(self):
        self.assertEqual(
            self.drill({101: 88, 103: 98}, validated=109, reopened=110),
            Recovery(12, 10),
        )

    def test_snapshot_only_and_unfinished_validation(self):
        self.assertEqual(self.drill({}, validated=None, reopened=None), Recovery(20, None))

    def test_cannot_serve_before_validation(self):
        with self.assertRaisesRegex(ValueError, "reopen before validation"):
            self.drill({101: 98}, validated=None, reopened=109)

    def test_outage_boundary_is_not_a_recoverable_commit(self):
        with self.assertRaisesRegex(ValueError, "pre-outage window"):
            self.drill({101: 100})

    def test_replayed_timestamps_must_be_monotonic(self):
        with self.assertRaisesRegex(ValueError, "time moved backward"):
            self.drill({101: 98, 102: 88})
