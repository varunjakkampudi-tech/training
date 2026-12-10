"""Classify known evidence for a fictional regional report-read review.

This is a decision worksheet, not policy evaluation or an AWS client.
The boolean inputs are conclusions supplied by the exercise.
"""

from dataclasses import dataclass
from enum import Enum


class Decision(str, Enum):
    WRONG_REGION = "stop: Region does not match the inventory"
    WRONG_OWNER = "stop: resource owner does not match the inventory"
    EXPLICIT_DENY = "stop: a relevant policy explicitly denies the read"
    MISSING_IDENTITY_APPROVAL = "stop: caller-side approval is missing"
    MISSING_OWNER_APPROVAL = "stop: owner-side cross-account approval is missing"
    READY_FOR_REVIEW = "fixture evidence is complete for the bounded read"


@dataclass(frozen=True)
class Resource:
    region: str
    owner_account: str


@dataclass(frozen=True)
class ReadEvidence:
    caller_account: str
    target: Resource
    identity_approved: bool
    owner_approved: bool = False
    explicitly_denied: bool = False


def review_read(expected: Resource, evidence: ReadEvidence) -> Decision:
    if evidence.target.region != expected.region:
        return Decision.WRONG_REGION
    if evidence.target.owner_account != expected.owner_account:
        return Decision.WRONG_OWNER
    if evidence.explicitly_denied:
        return Decision.EXPLICIT_DENY
    if not evidence.identity_approved:
        return Decision.MISSING_IDENTITY_APPROVAL
    if evidence.caller_account != expected.owner_account and not evidence.owner_approved:
        return Decision.MISSING_OWNER_APPROVAL
    return Decision.READY_FOR_REVIEW