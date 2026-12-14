"""Count a deliberately small exported-request fixture, not a cloud export."""
import unittest


def measure(rows):
    deliveries = {}
    for project, stamp, insert_id, attempt, operation in rows:
        if not all((project, stamp, insert_id, attempt, operation)):
            raise ValueError("missing fixture identity")
        key = project, stamp, insert_id
        identity = attempt, operation
        if key in deliveries and deliveries[key] != identity:
            raise ValueError("conflicting export identity")
        deliveries[key] = identity
    attempts = {(project, attempt) for (project, _, _), (attempt, _) in deliveries.items()}
    operations = {(project, operation) for (project, _, _), (_, operation) in deliveries.items()}
    return len(rows), len(deliveries), len(attempts), len(operations)


class ExportedRequestCounts(unittest.TestCase):
    def test_duplicate_export_and_retry_are_not_the_same(self):
        a = ("test-a", "09:00:00Z", "id-1", "http-1", "order-1")
        retry = ("test-a", "09:00:01Z", "id-2", "http-2", "order-1")
        other = ("test-b", "09:00:00Z", "id-1", "http-1", "order-1")
        self.assertEqual(measure([a, a, retry, other]), (4, 3, 3, 2))

    def test_conflicting_duplicate_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "conflicting"):
            measure([("p", "t", "id", "a", "o"), ("p", "t", "id", "b", "o")])

    def test_missing_identity_is_not_one_shared_unknown_group(self):
        with self.assertRaisesRegex(ValueError, "missing"):
            measure([("p", "t", "", "a", "o")])


if __name__ == "__main__":
    unittest.main()
