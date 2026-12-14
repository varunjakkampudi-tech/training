"""Deterministic evaluation of canned responses; no model or network calls."""
import json
import unittest

DEVELOPMENT_GROUPS = {"north-workshop", "east-workshop"}
HELD_OUT = [
    ("case-a", "south-workshop", "repair"),
    ("case-b", "west-workshop", "replace"),
    ("case-c", "south-workshop", "repair"),
]
BASELINE = {"case-a": '{"action":"repair"}', "case-b": "replace",
            "case-c": '{"action":"repair"}'}
CANDIDATE = {"case-a": '{"action":"repair"}', "case-b": '{"action":"replace"}',
             "case-c": '{"action":"replace"}'}


def evaluate(development_groups, held_out, baseline, candidate):
    if not held_out or development_groups.intersection(group for _, group, _ in held_out):
        raise ValueError("empty holdout or overlapping groups")
    ids = {case for case, _, _ in held_out}
    if len(ids) != len(held_out) or ids != baseline.keys() or ids != candidate.keys():
        raise ValueError("predictions must cover the same unique cases")

    def measure(predictions):
        valid, correct = 0, set()
        for case, _, expected in held_out:
            raw = predictions[case]
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                parsed = None
            conforms = (isinstance(parsed, dict) and parsed.keys() == {"action"}
                        and parsed["action"] in ("repair", "replace"))
            valid += conforms
            # Plain labels are semantically readable but violate the JSON contract.
            semantic = parsed["action"] if conforms else raw.strip()
            if semantic == expected:
                correct.add(case)
        return valid, correct

    baseline_valid, baseline_correct = measure(baseline)
    candidate_valid, candidate_correct = measure(candidate)
    regressions = sorted(baseline_correct - candidate_correct)
    return {
        "format_counts": (baseline_valid, candidate_valid),
        "accuracy_counts": (len(baseline_correct), len(candidate_correct)),
        "regressions": regressions,
        "release": candidate_valid > baseline_valid and not regressions,
    }


class FineTuningReleaseTest(unittest.TestCase):
    def test_format_gain_does_not_override_accuracy_regression(self):
        self.assertEqual(evaluate(DEVELOPMENT_GROUPS, HELD_OUT, BASELINE, CANDIDATE), {
            "format_counts": (2, 3), "accuracy_counts": (3, 2),
            "regressions": ["case-c"], "release": False,
        })

    def test_format_gain_with_accuracy_preserved_can_pass(self):
        corrected = CANDIDATE | {"case-c": '{"action":"repair"}'}
        self.assertTrue(evaluate(DEVELOPMENT_GROUPS, HELD_OUT, BASELINE, corrected)["release"])

    def test_overlapping_group_is_invalid_even_with_distinct_case_ids(self):
        with self.assertRaisesRegex(ValueError, "overlapping groups"):
            evaluate(DEVELOPMENT_GROUPS | {"south-workshop"}, HELD_OUT, BASELINE, CANDIDATE)

    def test_missing_prediction_cannot_silently_change_denominator(self):
        with self.assertRaisesRegex(ValueError, "same unique cases"):
            evaluate(DEVELOPMENT_GROUPS, HELD_OUT, BASELINE, {"case-a": CANDIDATE["case-a"]})
