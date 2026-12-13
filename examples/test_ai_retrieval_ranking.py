import unittest

from ai_retrieval_ranking import QueryScore, evaluate


class RetrievalRankingTest(unittest.TestCase):
    def test_disagreement_is_a_design_decision_not_a_math_error(self):
        labels = {"booking": {"policy", "exception"}, "receipt": {"receipt"}, "unknown": set()}
        early = evaluate(labels, {"booking": ["policy"], "receipt": ["receipt"], "unknown": []}, 3)
        broad = evaluate(labels, {
            "booking": ["index", "policy", "exception"], "receipt": ["index", "receipt"], "unknown": [],
        }, 3)
        self.assertEqual((early.macro_recall_at_k, early.mean_reciprocal_rank_at_k), (0.75, 1.0))
        self.assertEqual((broad.macro_recall_at_k, broad.mean_reciprocal_rank_at_k), (1.0, 0.5))
        self.assertEqual(broad.no_relevant_queries, ("unknown",))

    def test_cutoff_and_misses_do_not_shrink_either_denominator(self):
        result = evaluate({"hit": {"a", "b", "c"}, "miss": {"d"}},
                          {"hit": ["x", "a", "b", "c"], "miss": []}, 2)
        self.assertEqual(result.scores, {"hit": QueryScore(1 / 3, 0.5), "miss": QueryScore(0, 0)})
        self.assertEqual(result.macro_recall_at_k, 1 / 6)
        self.assertEqual(result.mean_reciprocal_rank_at_k, 0.25)

    def test_invalid_benchmarks_cannot_report_inflated_scores(self):
        with self.assertRaisesRegex(ValueError, "roster"):
            evaluate({"hit": {"a"}, "miss": {"b"}}, {"hit": ["a"]}, 1)
        with self.assertRaisesRegex(ValueError, "duplicate"):
            evaluate({"hit": {"a"}}, {"hit": ["a", "a"]}, 2)
        with self.assertRaisesRegex(ValueError, "no judged"):
            evaluate({"none": set()}, {"none": []}, 1)
        for k in (0, -1, 1.5, True):
            with self.subTest(k=k), self.assertRaisesRegex(ValueError, "positive integer"):
                evaluate({"hit": {"a"}}, {"hit": ["a"]}, k)
