from collections import Counter
from dataclasses import dataclass
from fractions import Fraction
import unittest


@dataclass(frozen=True)
class Case:
    case_id: str
    score: int
    answerable: bool


# Independent labels from a fictional library policy version. Scores are
# invented ordinals, not probabilities and not output from a model.
VALIDATION = (
    Case("weekday-hours", 90, True),
    Case("card-replacement", 74, True),
    Case("loan-period", 59, True),
    Case("renewal-count", 50, True),
    Case("next-year-schedule", 67, False),
    Case("unlisted-events", 53, False),
    Case("holiday-hours", 35, False),
    Case("room-reservation", 20, False),
)
HELD_OUT = (
    Case("pickup-window", 91, True),
    Case("return-box", 70, True),
    Case("digital-loan", 66, True),
    Case("donation-window", 44, True),
    Case("uncataloged-workshop", 76, False),
    Case("missing-weekend-hours", 60, False),
    Case("unlisted-printing-rate", 51, False),
    Case("unpublished-weeding-date", 10, False),
)
THRESHOLDS = (50, 70)


def evaluate(cases: tuple[Case, ...], threshold: int) -> dict[str, set[str]]:
    outcomes: dict[str, set[str]] = {key: set() for key in ("TP", "FP", "TN", "FN")}
    category = {
        (True, True): "TP", (True, False): "FP",
        (False, True): "FN", (False, False): "TN",
    }
    for case in cases:
        outcomes[category[case.score >= threshold, case.answerable]].add(case.case_id)
    return outcomes


def review_cost(outcomes: dict[str, set[str]]) -> int:
    return 3 * len(outcomes["FP"]) + len(outcomes["FN"])


def ratios(outcomes: dict[str, set[str]]) -> tuple[Fraction | None, ...]:
    tp, fp, tn, fn = (len(outcomes[key]) for key in ("TP", "FP", "TN", "FN"))
    def ratio(numerator: int, denominator: int) -> Fraction | None:
        return Fraction(numerator, denominator) if denominator else None
    return ratio(tp, tp + fp), ratio(tp, tp + fn), ratio(tp + fp, tp + fp + tn + fn)


class ThresholdLab(unittest.TestCase):
    def test_validation_selects_threshold_without_held_out_cases(self) -> None:
        ids = Counter(case.case_id for case in VALIDATION + HELD_OUT)
        self.assertEqual(set(ids.values()), {1})
        self.assertEqual(
            [review_cost(evaluate(VALIDATION, cutoff)) for cutoff in THRESHOLDS],
            [6, 2],
        )
        locked = min(THRESHOLDS, key=lambda cutoff: (review_cost(evaluate(VALIDATION, cutoff)), -cutoff))
        self.assertEqual(locked, 70)

    def test_held_out_outcomes_and_ratios(self) -> None:
        loose = evaluate(HELD_OUT, 50)
        strict = evaluate(HELD_OUT, 70)
        self.assertEqual(loose, {
            "TP": {"pickup-window", "return-box", "digital-loan"},
            "FP": {"uncataloged-workshop", "missing-weekend-hours", "unlisted-printing-rate"},
            "TN": {"unpublished-weeding-date"},
            "FN": {"donation-window"},
        })
        self.assertEqual(strict, {
            "TP": {"pickup-window", "return-box"},
            "FP": {"uncataloged-workshop"},
            "TN": {"missing-weekend-hours", "unlisted-printing-rate", "unpublished-weeding-date"},
            "FN": {"digital-loan", "donation-window"},
        })
        self.assertEqual(ratios(loose), (Fraction(1, 2), Fraction(3, 4), Fraction(3, 4)))
        self.assertEqual(ratios(strict), (Fraction(2, 3), Fraction(1, 2), Fraction(3, 8)))
        self.assertEqual((review_cost(loose), review_cost(strict)), (10, 5))

    def test_no_predicted_positives_does_not_imply_perfect_precision(self) -> None:
        self.assertEqual(ratios(evaluate(HELD_OUT, 100)), (None, Fraction(0), Fraction(0)))


if __name__ == "__main__":
    unittest.main()
