"""Fit one scalar adapter to fictional examples with a frozen base weight."""
import unittest


def fit_adapter(examples, steps=20):
    base, adapter = 1.0, 0.0
    for _ in range(steps):
        gradient = sum(2 * x * ((base + adapter) * x - y) for x, y in examples)
        adapter -= 0.1 * gradient / len(examples)
    return base, adapter


class AdapterLab(unittest.TestCase):
    def test_held_out_example(self):
        base, adapter = fit_adapter([(1, 2), (-1, -2)])
        self.assertEqual(base, 1)
        self.assertLess(abs((base + adapter) * 3 - 6), 0.04)

    def test_no_training_steps_preserves_baseline(self):
        self.assertEqual(fit_adapter([(1, 2)], steps=0), (1, 0))


if __name__ == "__main__":
    unittest.main()
