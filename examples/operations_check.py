"""Synthetic SLO, rollout, and defensive policy practice, Python 3.10+."""
from dataclasses import dataclass
from decimal import Decimal


def objective_summary(good: int, eligible: int, objective: Decimal):
    """Return (good_fraction, burn); empty windows have no observed result."""
    if not 0 < objective < 1 or not 0 <= good <= eligible:
        raise ValueError("inconsistent window or objective")
    if eligible == 0:
        return None
    return Decimal(good) / eligible, Decimal(eligible - good) / eligible / (1 - objective)


@dataclass(frozen=True)
class Rollout:
    desired: int
    updated: int
    candidate_ready: int
    serving: int
    deadline_exceeded: bool = False


def rollout_action(status: Rollout) -> str:
    """Interpret a normalized synthetic snapshot, not a Kubernetes API response."""
    if not 0 <= status.candidate_ready <= status.updated <= status.desired or status.serving < status.candidate_ready:
        raise ValueError("inconsistent synthetic rollout snapshot")
    if status.desired == 0:
        return "scaled-down"
    if status.deadline_exceeded:
        return "inspect-and-decide"
    if status.candidate_ready == status.desired and status.serving == status.desired:
        return "verify-smoke-test"
    return "hold-promotion"


@dataclass(frozen=True)
class Actor:
    member_id: str
    project: str
    role: str


def may_access(actor: Actor, action: str, project: str, owner_id: str) -> bool:
    """Example policy: exact project; export requires supervisor."""
    if not project or not actor.member_id or actor.project != project:
        return False
    if action == "export":
        return actor.role == "supervisor"
    if action == "read":
        return actor.role in {"supervisor", "agent"} or (
            actor.role == "customer" and actor.member_id == owner_id
        )
    return False


if __name__ == "__main__":
    fraction, burn = objective_summary(9980, 10000, Decimal("0.999"))
    print(f"Good: {fraction:.1%}; budget burn: {burn:g}x")
    print(rollout_action(Rollout(2, 1, 0, 2, deadline_exceeded=True)))
