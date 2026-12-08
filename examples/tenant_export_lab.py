"""Authorization lifecycle of a synthetic queued export; no external services."""
import csv
from io import StringIO
import sqlite3

SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE members (
  tenant TEXT NOT NULL, actor TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  PRIMARY KEY (tenant, actor)
);
CREATE TABLE projects (
  tenant TEXT NOT NULL, project TEXT NOT NULL, title TEXT NOT NULL, PRIMARY KEY (tenant, project)
);
CREATE TABLE jobs (
  id INTEGER PRIMARY KEY, tenant TEXT NOT NULL, actor TEXT NOT NULL, project TEXT NOT NULL,
  revision INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'ready', 'denied')),
  FOREIGN KEY (tenant, actor) REFERENCES members (tenant, actor),
  FOREIGN KEY (tenant, project) REFERENCES projects (tenant, project)
);
CREATE TABLE results (
  job_id INTEGER PRIMARY KEY REFERENCES jobs (id), contents TEXT NOT NULL
);
"""


def initialize(db):
    db.executescript(SCHEMA)


def enqueue(db, tenant, actor, project):
    """Receive trusted actor context from an authentication boundary outside this lab."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        cursor = db.execute(
            """INSERT INTO jobs(tenant,actor,project,revision)
               SELECT m.tenant,m.actor,p.project,m.revision
               FROM members m JOIN projects p ON p.tenant=m.tenant
               WHERE m.tenant=? AND m.actor=? AND p.project=? AND m.enabled=1""",
            (tenant, actor, project),
        )
        return cursor.lastrowid if cursor.rowcount == 1 else None


def run_job(db, job_id):
    """The queue supplies a server-created job ID, not authorization claims."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            """SELECT j.state,j.project,p.title,
                      (m.enabled=1 AND m.revision=j.revision)
               FROM jobs j
               JOIN members m ON m.tenant=j.tenant AND m.actor=j.actor
               JOIN projects p ON p.tenant=j.tenant AND p.project=j.project
               WHERE j.id=?""",
            (job_id,),
        ).fetchone()
        if row is None:
            return "missing"
        state, project, title, allowed = row
        if state == "denied" or not allowed:
            db.execute("UPDATE jobs SET state='denied' WHERE id=?", (job_id,))
            return "denied"
        if state == "ready":
            return "unchanged"
        if state != "queued":
            raise RuntimeError("Unexpected export state")
        transition = db.execute("UPDATE jobs SET state='ready' WHERE id=? AND state='queued'", (job_id,))
        if transition.rowcount != 1:
            raise RuntimeError("Export did not make the queued-to-ready transition")
        csv_buffer = StringIO(newline="")
        csv.writer(csv_buffer, lineterminator="\r\n").writerows([("project", "title"), (project, title)])
        db.execute("INSERT INTO results VALUES (?,?)", (job_id, csv_buffer.getvalue()))
        return "ready"


def download(db, tenant, actor, job_id):
    row = db.execute(
        """SELECT r.contents FROM results r
           JOIN jobs j ON j.id=r.job_id
           JOIN members m ON m.tenant=j.tenant AND m.actor=j.actor
           WHERE j.tenant=? AND j.actor=? AND j.id=? AND j.state='ready'
             AND m.enabled=1 AND m.revision=j.revision""",
        (tenant, actor, job_id),
    ).fetchone()
    return row[0] if row else None


def demo_connection():
    db = sqlite3.connect(":memory:")
    initialize(db)
    with db:
        db.executemany("INSERT INTO members VALUES (?,?,?,?)", [
            ("north", "employee", 1, 1), ("south", "employee", 1, 1),
            ("north", "reviewer", 1, 1),
        ])
        db.executemany("INSERT INTO projects VALUES (?,?,?)", [
            ("north", "weekly", "North weekly"), ("south", "weekly", "South weekly"),
        ])
    return db
