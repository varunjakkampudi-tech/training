from decimal import Decimal
import unittest

from operations_check import Actor, Rollout, may_access, objective_summary, rollout_action


class OperationsChecks(unittest.TestCase):
    def test_slo_burn_is_ratio_and_no_traffic_is_not_success(self):
        self.assertEqual(objective_summary(9980, 10000, Decimal("0.999")), (Decimal("0.998"), Decimal(2)))
        self.assertIsNone(objective_summary(0, 0, Decimal("0.999")))
        with self.assertRaises(ValueError):
            objective_summary(3, 2, Decimal("0.999"))

    def test_bad_candidate_does_not_promote_despite_stable_endpoints(self):
        self.assertEqual(rollout_action(Rollout(2, 1, 0, 2)), "hold-promotion")
        self.assertEqual(rollout_action(Rollout(2, 1, 0, 2, True)), "inspect-and-decide")

    def test_ready_revision_still_needs_smoke(self):
        self.assertEqual(rollout_action(Rollout(2, 2, 2, 2)), "verify-smoke-test")
        self.assertEqual(rollout_action(Rollout(0, 0, 0, 0)), "scaled-down")

    def test_policy_restricts_project_owner_role_and_action(self):
        customer = Actor("c1", "demo-a", "customer")
        self.assertTrue(may_access(customer, "read", "demo-a", "c1"))
        self.assertFalse(may_access(customer, "read", "demo-a", "c2"))
        self.assertFalse(may_access(customer, "read", "demo-b", "c1"))
        self.assertFalse(may_access(Actor("a1", "demo-a", "agent"), "export", "demo-a", "c1"))
        supervisor = Actor("s1", "demo-a", "supervisor")
        self.assertTrue(may_access(supervisor, "export", "demo-a", "c1"))
        self.assertFalse(may_access(supervisor, "delete", "demo-a", "c1"))


if __name__ == "__main__":
    unittest.main()
