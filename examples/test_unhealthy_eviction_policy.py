"""Model one matching, fresh PDB and a Running Pod; no cluster or eviction."""
from dataclasses import dataclass
import unittest


@dataclass(frozen=True)
class Budget:
    policy: str
    generation: int
    observed: int
    healthy: int
    desired: int
    allowed: int


def diagnose_running_pod(*, ready, budget):
    if budget.observed != budget.generation:
        return "inspect stale status"
    if budget.policy not in ("IfHealthyBudget", "AlwaysAllow"):
        return "inspect unknown policy"
    if not ready and (
        budget.policy == "AlwaysAllow"
        or budget.healthy >= budget.desired > 0
    ):
        return "eligible"
    return "eligible" if budget.allowed > 0 else "budget blocks"


class UnhealthyEvictionTests(unittest.TestCase):
    def test_unhealthy_running_target_responds_to_policy(self):
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("IfHealthyBudget", 1, 1, 1, 2, 0)), "budget blocks")
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("AlwaysAllow", 1, 1, 1, 2, 0)), "eligible")
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("IfHealthyBudget", 1, 1, 2, 2, 0)), "eligible")

    def test_zero_desired_does_not_admit_without_allowance(self):
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("IfHealthyBudget", 1, 1, 0, 0, 0)), "budget blocks")
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("IfHealthyBudget", 1, 1, 0, 0, 1)), "eligible")

    def test_healthy_target_still_uses_allowed(self):
        for allowed, result in ((0, "budget blocks"), (1, "eligible")):
            self.assertEqual(diagnose_running_pod(ready=True, budget=Budget("AlwaysAllow", 1, 1, 2, 2, allowed)), result)

    def test_stale_or_unknown_evidence_is_not_a_prediction(self):
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("AlwaysAllow", 2, 1, 1, 2, 0)), "inspect stale status")
        self.assertEqual(diagnose_running_pod(ready=False, budget=Budget("FuturePolicy", 1, 1, 1, 2, 0)), "inspect unknown policy")


if __name__ == "__main__":
    unittest.main()
