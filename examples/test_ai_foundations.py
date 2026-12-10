import unittest

from ai_foundations import (Policy, attention_scalar, cosine, eligible_context,
                            lookup_proposal, negative_log_likelihood)


class AIFoundations(unittest.TestCase):
    def test_probability_and_masked_attention(self):
        self.assertAlmostEqual(negative_log_likelihood(.8), .22314355)
        self.assertGreater(negative_log_likelihood(.2), negative_log_likelihood(.8))
        self.assertAlmostEqual(attention_scalar([1, 0], [4, 0], [True, True]), 2.9242343)
        self.assertEqual(attention_scalar([1, 0], [4, 0], [True, False]), 4)
        self.assertAlmostEqual(attention_scalar([1001, 1000], [4, 0], [True, True]), 2.9242343)
        with self.assertRaises(ValueError):
            attention_scalar([1], [4], [False])

    def test_cosine_and_scope_before_relevance(self):
        public = Policy("p", "public", "Main branch closes at 6.", (.9, .3))
        staff = Policy("s", "staff", "Fictional staff policy.", (1., 0.))
        self.assertEqual(cosine([1, 0], [2, 0]), 1)
        self.assertEqual(cosine([1, 0], [0, 2]), 0)
        with self.assertRaises(ValueError):
            cosine([1, 0], [0, 0])
        self.assertEqual(eligible_context([1, 0], [staff, public], trusted_audience="public"), public)
        self.assertIsNone(eligible_context([1, 0], [staff], trusted_audience="public"))
        self.assertIsNone(eligible_context([0, 1], [public], trusted_audience="public"))

    def test_shape_does_not_confer_tool_authority(self):
        proposal = {"action": "lookup", "title": "  Sample Atlas  "}
        self.assertEqual(lookup_proposal(proposal, can_lookup=True), "Sample Atlas")
        self.assertIsNone(lookup_proposal(proposal, can_lookup=False))
        self.assertIsNone(lookup_proposal({**proposal, "audience": "staff"}, can_lookup=True))
        self.assertIsNone(lookup_proposal({**proposal, "title": ""}, can_lookup=True))
        self.assertIsNone(lookup_proposal({**proposal, "action": "modify"}, can_lookup=True))
