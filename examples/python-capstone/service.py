"""Python backend capstone: typed service layer with validation and pagination."""
from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal


class ValidationError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Task:
    id: int
    title: str
    done: bool = False
    price: Decimal = Decimal("0")


@dataclass
class TaskService:
    _tasks: dict[int, Task] = field(default_factory=dict)
    _next: int = 1

    def create(self, title: str, price: str = "0") -> Task:
        title = title.strip()
        if not title:
            raise ValidationError("title required")
        try:
            amount = Decimal(price)
        except Exception as exc:
            raise ValidationError("price must be decimal") from exc
        if amount < 0:
            raise ValidationError("price must be >= 0")
        task = Task(id=self._next, title=title, price=amount)
        self._tasks[task.id] = task
        self._next += 1
        return task

    def list_page(self, *, after_id: int = 0, limit: int = 20) -> list[Task]:
        if limit < 1 or limit > 100:
            raise ValidationError("limit 1..100")
        return [t for t in sorted(self._tasks.values(), key=lambda x: x.id) if t.id > after_id][:limit]
