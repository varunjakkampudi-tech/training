from dataclasses import replace
import unittest

from aws_boundary_worksheet import Decision, ReadEvidence, Resource, review_read


class ReadReviewTests(unittest.TestCase):
    expected = Resource(region="eu-west-1", owner_account="reports")
    cross_account = ReadEvidence(
        caller_account="analysis", target=expected,
        identity_approved=True, owner_approved=True,
    )

    def test_wrong_target_is_a_routing_finding_not_an_iam_result(self):
        for resource, outcome in (
            (Resource("eu-central-1", "reports"), Decision.WRONG_REGION),
            (Resource("eu-west-1", "archive"), Decision.WRONG_OWNER),
        ):
            with self.subTest(resource=resource):
                evidence = replace(self.cross_account, target=resource)
                self.assertIs(review_read(self.expected, evidence), outcome)

    def test_cross_account_read_requires_both_sides_in_this_worksheet(self):
        for overrides, outcome in (
            ({}, Decision.READY_FOR_REVIEW),
            ({"identity_approved": False}, Decision.MISSING_IDENTITY_APPROVAL),
            ({"owner_approved": False}, Decision.MISSING_OWNER_APPROVAL),
            ({"explicitly_denied": True}, Decision.EXPLICIT_DENY),
        ):
            with self.subTest(overrides=overrides):
                evidence = replace(self.cross_account, **overrides)
                self.assertIs(review_read(self.expected, evidence), outcome)

    def test_same_account_read_does_not_trigger_cross_account_review(self):
        evidence = ReadEvidence("reports", self.expected, identity_approved=True)
        self.assertIs(review_read(self.expected, evidence), Decision.READY_FOR_REVIEW)