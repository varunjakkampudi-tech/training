"""Read a synthetic workboard through two different tenant data layouts."""

from dataclasses import dataclass
import sqlite3


@dataclass(frozen=True)
class Scope:
    account: str


MEMBERSHIPS = {
    ("sam", "orchard"): "reader",
    ("sam", "harbor"): "reader",
    ("lee", "orchard"): "reader",
    ("lee", "harbor"): "pending",
}
RECORDS = (
    ("orchard", 7, "Pack apples"),
    ("orchard", 8, "Count baskets"),
    ("harbor", 7, "Check the dock"),
)


def resolve_scope(actor, requested_account):
    """An authenticated actor is supplied by the caller, not the request body."""
    if MEMBERSHIPS.get((actor, requested_account)) != "reader":
        raise PermissionError("No active board membership")
    return Scope(requested_account)


class SharedRows:
    def __init__(self, connection):
        self.connection = connection
        connection.execute(
            "CREATE TABLE tasks (account TEXT NOT NULL, task_id INTEGER NOT NULL, "
            "title TEXT NOT NULL, PRIMARY KEY (account, task_id))"
        )
        connection.executemany("INSERT INTO tasks VALUES (?, ?, ?)", RECORDS)

    def read(self, scope, task_id):
        row = self.connection.execute(
            "SELECT title FROM tasks WHERE account = ? AND task_id = ?",
            (scope.account, task_id),
        ).fetchone()
        return row[0] if row else None


class SeparateDatabases:
    def __init__(self, connections):
        self.connections = connections
        for connection in connections.values():
            connection.execute(
                "CREATE TABLE tasks (task_id INTEGER PRIMARY KEY, title TEXT NOT NULL)"
            )
        for account, task_id, title in RECORDS:
            connections[account].execute("INSERT INTO tasks VALUES (?, ?)", (task_id, title))

    def read(self, scope, task_id):
        row = self.connections[scope.account].execute(
            "SELECT title FROM tasks WHERE task_id = ?", (task_id,)
        ).fetchone()
        return row[0] if row else None


def read_task(repository, actor, requested_account, task_id):
    scope = resolve_scope(actor, requested_account)
    return repository.read(scope, task_id)