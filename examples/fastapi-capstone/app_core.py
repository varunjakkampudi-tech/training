"""FastAPI capstone core: validation, dependency, error envelope.

Mirrors Pydantic input/output separation and Depends-style current-user
resolution without requiring the framework installed.
"""
from dataclasses import dataclass


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass
class ItemIn:
    name: str
    price: float
    qty: int = 1

    def validate(self) -> "ItemIn":
        if not self.name.strip():
            raise ApiError(422, "name required")
        if self.price < 0:
            raise ApiError(422, "price must be >= 0")
        if self.qty < 1:
            raise ApiError(422, "qty must be >= 1")
        return self


def item_out(item: ItemIn, item_id: int, owner: str) -> dict:
    # Response model: internal fields never leak.
    return {"id": item_id, "name": item.name, "price": item.price, "qty": item.qty, "owner": owner}


def current_user(token: str | None, users: dict[str, str]) -> str:
    if not token or token not in users:
        raise ApiError(401, "unauthorized")
    return users[token]


def create_item(payload: dict, token: str | None, users: dict[str, str], store: list[dict]) -> dict:
    owner = current_user(token, users)
    item = ItemIn(**payload).validate()
    record = item_out(item, len(store) + 1, owner)
    store.append(record)
    return record
