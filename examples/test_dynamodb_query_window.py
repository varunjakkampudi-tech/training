"""Offline model of evaluated versus returned rows; not a DynamoDB emulator."""

import unittest


def pages(ordered_rows, limit):
    """Yield (matching IDs, evaluated count, synthetic continuation offset)."""
    if limit < 1:
        raise ValueError("limit must be positive")
    offset = 0
    while True:
        window = ordered_rows[offset:offset + limit]
        offset += len(window)
        # Model an exact boundary where the caller has to ask once more.
        cursor = offset if len(window) == limit else None
        yield ([key for key, state in window if state == "READY"], len(window), cursor)
        if cursor is None:
            return


class DynamoQueryWindowTests(unittest.TestCase):
    def test_empty_filtered_page_is_not_the_end(self):
        rows = [(1, "QUEUED"), (2, "QUEUED"), (3, "READY")]
        self.assertEqual(list(pages(rows, 2)), [([], 2, 2), ([3], 1, None)])

    def test_cursor_can_precede_an_empty_terminal_page(self):
        self.assertEqual(list(pages([(1, "READY")], 1)), [([1], 1, 1), ([], 0, None)])

    def test_indexed_access_pattern_evaluates_fewer_rows_in_this_fixture(self):
        primary = [(i, "READY" if i in (4, 9) else "QUEUED") for i in range(12)]
        sparse_index = [row for row in primary if row[1] == "READY"]
        results = [list(pages(rows, 3)) for rows in (primary, sparse_index)]
        for result in results:
            self.assertEqual([key for matches, _, _ in result for key in matches], [4, 9])
        self.assertEqual([sum(evaluated for _, evaluated, _ in result) for result in results], [12, 2])

    def test_reject_nonpositive_limit(self):
        with self.assertRaises(ValueError):
            list(pages([], 0))
