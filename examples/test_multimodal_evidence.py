"""Test a fictional field-resolution policy, not OCR or speech recognition."""
from dataclasses import dataclass
import unittest


@dataclass(frozen=True)
class Observation:
    modality: str
    origin: str
    pointer: str
    value: str
    usable: bool


def reconcile(ocr: Observation, speech: Observation):
    evidence = (ocr, speech)
    if not all(item.usable for item in evidence):
        return None, "request-clearer-source", evidence
    if ocr.origin == speech.origin:
        return None, "request-independent-source", evidence
    if ocr.value != speech.value:
        return None, "confirm-conflicting-field", evidence
    return ocr.value, "corroborated", evidence


class MultimodalEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.sign = Observation("ocr", "photo-01", "hours crop", "18:00", True)
        self.audio = Observation("speech", "recording-02", "04–06 s", "18:00", True)

    def test_agreement_corroborates_with_both_source_pointers(self):
        self.assertEqual(
            reconcile(self.sign, self.audio),
            ("18:00", "corroborated", (self.sign, self.audio)),
        )

    def test_conflict_returns_no_value_and_keeps_both_observations(self):
        conflicting = Observation("speech", "recording-02", "04–06 s", "19:00", True)
        value, reason, evidence = reconcile(self.sign, conflicting)
        self.assertIsNone(value)
        self.assertEqual(reason, "confirm-conflicting-field")
        self.assertEqual(evidence, (self.sign, conflicting))

    def test_same_origin_is_not_independent(self):
        narrated_image = Observation("speech", "photo-01", "04–06 s", "18:00", True)
        self.assertEqual(
            reconcile(self.sign, narrated_image)[:2], (None, "request-independent-source")
        )

    def test_unusable_evidence_abstains_even_when_extracted_values_agree(self):
        glare = Observation("ocr", "photo-01", "hours crop", "18:00", False)
        self.assertEqual(reconcile(glare, self.audio)[:2], (None, "request-clearer-source"))


if __name__ == "__main__":
    unittest.main()
