"""Offline EBS incident worksheet. Evidence is fictional; no system calls."""

from dataclasses import dataclass, replace
import unittest


@dataclass(frozen=True)
class Evidence:
    requested_gib: int
    modification: str
    same_volume: bool
    same_mount: bool
    device_gib: int
    partition_gib: int | None
    filesystem_gib: int
    filesystem: str
    simple_layout: bool = True


def first_unfinished_layer(evidence: Evidence) -> str:
    """Classify evidence for a simple stack; do not prescribe mutations."""
    if not (evidence.same_volume and evidence.same_mount):
        return "verify-identity"
    if not evidence.simple_layout or evidence.filesystem not in {"ext4", "xfs"}:
        return "inspect-layout"
    if evidence.modification not in {"optimizing", "completed"}:
        return "check-cloud-modification"
    container = (
        evidence.device_gib
        if evidence.partition_gib is None
        else evidence.partition_gib
    )
    if not 0 < evidence.filesystem_gib <= container <= evidence.device_gib:
        return "refresh-inconsistent-evidence"
    if evidence.device_gib < evidence.requested_gib:
        return "check-guest-device"
    # Fixture values are whole GiB and omit alignment/metadata overhead.
    if evidence.partition_gib is not None and container < evidence.device_gib:
        return "inspect-partition"
    if evidence.filesystem_gib < container:
        return "inspect-filesystem"
    return "verify-application"


BASE = Evidence(40, "optimizing", True, True, 40, 20, 20, "ext4")


class EbsTriageTests(unittest.TestCase):
    def test_partition_and_filesystem_are_distinct(self):
        snapshots = [(20, 20, "inspect-partition"), (40, 20, "inspect-filesystem"),
                     (40, 40, "verify-application")]
        for partition, filesystem, expected in snapshots:
            with self.subTest(partition=partition, filesystem=filesystem):
                self.assertEqual(first_unfinished_layer(replace(
                    BASE, partition_gib=partition, filesystem_gib=filesystem
                )), expected)

    def test_no_partition_means_no_partition_step(self):
        self.assertEqual(first_unfinished_layer(replace(
            BASE, partition_gib=None, filesystem="xfs"
        )), "inspect-filesystem")

    def test_matching_identity_precedes_even_healthy_sizes(self):
        for change in ({"same_volume": False}, {"same_mount": False}):
            with self.subTest(change=change):
                self.assertEqual(first_unfinished_layer(replace(
                    BASE, partition_gib=40, filesystem_gib=40, **change
                )), "verify-identity")

    def test_unclear_layout_and_conflicting_observations_stop(self):
        for change, expected in [
            ({"simple_layout": False}, "inspect-layout"),
            ({"filesystem": "unknown"}, "inspect-layout"),
            ({"partition_gib": 50}, "refresh-inconsistent-evidence"),
            ({"filesystem_gib": 30}, "refresh-inconsistent-evidence"),
        ]:
            with self.subTest(change=change):
                self.assertEqual(first_unfinished_layer(replace(BASE, **change)), expected)

    def test_cloud_state_and_os_device_are_independent(self):
        self.assertEqual(first_unfinished_layer(replace(
            BASE, modification="modifying"
        )), "check-cloud-modification")
        self.assertEqual(first_unfinished_layer(replace(
            BASE, device_gib=20
        )), "check-guest-device")
