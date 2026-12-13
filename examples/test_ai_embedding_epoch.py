import unittest

from ai_embedding_epoch import NEW, NEW_QUERY, OLD, OLD_QUERY, best_match


class EmbeddingEpochTests(unittest.TestCase):
    def test_full_cutover_and_full_rollback_keep_intent(self):
        self.assertEqual(best_match(OLD_QUERY, OLD), "returns")
        self.assertEqual(best_match(NEW_QUERY, NEW), "returns")

    def test_query_only_cutover_rejects_equal_width_stale_index(self):
        self.assertEqual(len(NEW_QUERY.values), len(OLD[0].vector.values))
        with self.assertRaisesRegex(ValueError, "incompatible embedding space"):
            best_match(NEW_QUERY, OLD)

    def test_backfill_with_one_stale_row_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "incompatible embedding space"):
            best_match(NEW_QUERY, (NEW[0], OLD[1]))
