"""Verify the tenant guide's SQL against a temporary local PostgreSQL cluster."""
from html import unescape
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import tempfile


def main():
    guide = Path(__file__).resolve().parents[1] / "multitenant-saas.html"
    blocks = re.findall(r"<pre><code>(.*?)</code></pre>", guide.read_text(encoding="utf-8"), re.S)
    table = unescape(blocks[1]).split("--", 1)[0]
    policy = unescape(blocks[2]).split("--", 1)[0]
    for binary in ("initdb", "pg_ctl", "psql"):
        if not shutil.which(binary):
            raise SystemExit(f"Add the PostgreSQL bin directory to PATH: missing {binary}")
    with tempfile.TemporaryDirectory(prefix="training-tenant-") as folder:
        root = Path(folder)
        cluster = root / "cluster"
        password_file = root / "password.txt"
        password = secrets.token_urlsafe(24)
        password_file.write_text(password + "\n", encoding="ascii")
        env = {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}
        env.update(PGPASSWORD=password, PGCONNECT_TIMEOUT="5")

        def run(*args, script=None, **kwargs):
            return subprocess.run(args, cwd=root, env=env, input=script, text=True, timeout=35, check=True, **kwargs)

        run("initdb", "-D", str(cluster), "-U", "lab_owner", "--auth=scram-sha-256",
            "--encoding=UTF8", "--locale=C", "--pwfile", str(password_file), stdout=subprocess.DEVNULL)
        password_file.unlink()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        ctl = ("pg_ctl", "-D", str(cluster))
        try:
            with (root / "startup.log").open("w", encoding="utf-8") as log:
                run(*ctl, "-o", f"-h 127.0.0.1 -p {port}", "-l", str(root / "server.log"),
                    "-w", "-t", "20", "start", stdout=log, stderr=log)
            a = "00000000-0000-0000-0000-000000000001"
            b = "00000000-0000-0000-0000-000000000002"
            sql = f"""
{table}
INSERT INTO projects(tenant_id,id,slug) VALUES ('{a}','{a}','atlas'), ('{b}','{b}','beacon');
{policy}
CREATE ROLE tenant_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT SELECT ON projects TO tenant_app;
SET ROLE tenant_app;
SELECT 'unscoped=' || count(*) FROM projects;
BEGIN;
SELECT set_config('app.tenant_id', '{a}', true);
SELECT 'first=' || coalesce(string_agg(slug, ','), 'none') FROM projects;
COMMIT;
SELECT 'after_commit=' || count(*) FROM projects;
BEGIN;
SELECT set_config('app.tenant_id', '{b}', true);
SELECT 'second=' || coalesce(string_agg(slug, ','), 'none') FROM projects;
ROLLBACK;
SELECT 'after_rollback=' || count(*) FROM projects;
"""
            output = run("psql", "-XqwAt", "-U", "lab_owner", "-h", "127.0.0.1",
                         "-p", str(port), "-d", "postgres", "-v", "ON_ERROR_STOP=1",
                         script=sql, capture_output=True).stdout
            rows = [line for line in output.splitlines() if "=" in line]
            expected = ["unscoped=0", "first=atlas", "after_commit=0", "second=beacon", "after_rollback=0"]
            if rows != expected:
                raise RuntimeError(f"Expected {expected}; observed {rows}")
            print("PASS: exact guide policy scopes tenants and denies reads before and after transaction context.")
        finally:
            if (cluster / "postmaster.pid").exists():
                run(*ctl, "-w", "-t", "20", "-m", "fast", "stop", stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
