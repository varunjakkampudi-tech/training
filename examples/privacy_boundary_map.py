"""Map synthetic receipt fields before they cross process boundaries."""

from dataclasses import dataclass


@dataclass(frozen=True)
class FieldRule:
    purpose: str
    recipients: frozenset[str]


# These keys are classifications for this fixture, not a universal privacy policy.
FIELDS = {
    "order_ref": FieldRule("match the receipt to the order", frozenset({"support"})),
    "delivery_email": FieldRule("send the receipt", frozenset({"mailer"})),
    "delivery_state": FieldRule("resolve receipt issues", frozenset({"support"})),
    "result_code": FieldRule("count receipt outcomes", frozenset({"metrics"})),
    "payment_token": FieldRule("not needed for receipt handling", frozenset()),
}
DESTINATIONS = frozenset({"mailer", "support", "metrics"})


def project(fields: dict[str, str], destination: str) -> dict[str, str]:
    """Return only the fields needed at the named destination."""
    if destination not in DESTINATIONS:
        raise ValueError("unknown fixture destination")
    return {
        key: fields[key]
        for key, rule in FIELDS.items()
        if destination in rule.recipients and key in fields
    }
