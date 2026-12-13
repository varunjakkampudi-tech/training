import unittest
from hashlib import sha256

from aws_s3_version_read import Read, Version, matches_manifest, read


class S3VersionReadTests(unittest.TestCase):
    history = (Version("m", None), Version("v2", b"draft"), Version("v1", b"approved"))
    approved = sha256(b"approved").hexdigest()

    def test_current_marker_does_not_fall_back_to_older_bytes(self):
        self.assertEqual(read(self.history), Read(404, delete_marker=True))
        self.assertEqual(read(self.history, "m"), Read(405, delete_marker=True))

    def test_recovery_checks_specific_version_bytes(self):
        self.assertTrue(matches_manifest(read(self.history, "v1"), self.approved))
        self.assertFalse(matches_manifest(read(self.history, "v2"), self.approved))

    def test_missing_and_empty_are_different_from_delete_marker(self):
        self.assertEqual(read(self.history, "missing"), Read(404))
        self.assertFalse(matches_manifest(read(self.history[:-1], "v1"), self.approved))
        self.assertEqual(read((Version("empty", b""),)), Read(200, payload=b""))
