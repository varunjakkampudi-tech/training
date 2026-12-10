"""Synthetic paired release decision for an answer-only library help desk."""
from dataclasses import dataclass
import unittest


@dataclass(frozen=True)
class Review:
    useful: bool
    unsupported: bool = False


# Frozen before comparing release bundles; case IDs are synthetic.
SUITE = {
    "primary": ("p1", "p2", "p3", "p4", "p5"),
    "second-language": ("s1", "s2"),
}


def assess(baseline, candidate):
    expected = {case for cases in SUITE.values() for case in cases}
    if set(baseline) != expected or set(candidate) != expected:
        return "hold-incomplete", {}
    evidence = {
        name: (
            sum(baseline[c].useful for c in cases),
            sum(candidate[c].useful for c in cases),
            len(cases),
        )
        for name, cases in SUITE.items()
    }
    if any(result.unsupported for result in candidate.values()):
        return "hold-unsupported-answer", evidence
    if any(after < before for before, after, _ in evidence.values()):
        return "hold-slice-regression", evidence
    return "eligible-for-human-review", evidence


def reviews(*useful):
    return {case: Review(case in useful) for cases in SUITE.values() for case in cases}


class ReleasePolicyTest(unittest.TestCase):
    def setUp(self):
        self.baseline = reviews("p1", "p2", "s1", "s2")
        self.candidate = reviews("p1", "p2", "p3", "p4", "p5", "s1", "s2")

    def test_aggregate_win_cannot_hide_protected_slice_drop(self):
        self.candidate["s2"] = Review(False)
        decision, evidence = assess(self.baseline, self.candidate)
        self.assertEqual(evidence, {"primary": (2, 5, 5), "second-language": (2, 1, 2)})
        self.assertEqual(decision, "hold-slice-regression")

    def test_one_unsupported_answer_blocks_even_when_usefulness_passes(self):
        self.candidate["p5"] = Review(True, unsupported=True)
        self.assertEqual(assess(self.baseline, self.candidate)[0], "hold-unsupported-answer")

    def test_missing_or_replaced_case_cannot_change_denominator(self):
        self.candidate.pop("s2")
        self.assertEqual(assess(self.baseline, self.candidate), ("hold-incomplete", {}))
        self.candidate["s3"] = Review(True)
        self.assertEqual(assess(self.baseline, self.candidate), ("hold-incomplete", {}))

    def test_passing_local_gate_is_only_human_review_eligibility(self):
        decision, evidence = assess(self.baseline, self.candidate)
        self.assertEqual(decision, "eligible-for-human-review")
        self.assertEqual(sum(row[1] for row in evidence.values()), 7)
