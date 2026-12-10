"""Verify and restore a disposable PostgreSQL 17 physical backup on Linux."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shlex
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile


def binaries(variable, default=None):
    value = os.environ.get(variable)
    directory = Path(value) if value else default
    if directory is None or not directory.is_absolute() or not directory.is_dir():
        raise SystemExit(f"Set {variable} to an absolute directory of trusted PostgreSQL 17 tools.")
    return directory.resolve()


def loopback_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@contextmanager
def cluster(server, run, data, log):
    port = loopback_port()
    # Override transport on every start, including for a restored configuration.
    options = shlex.join(["-c", "listen_addresses=127.0.0.1", "-c",
                          "unix_socket_directories=", "-p", str(port)])
    try:
        try:
            run(server / "pg_ctl", "-D", data, "-l", log, "-o", options, "-w", "-t", "20", "start")
        except RuntimeError as error:
            detail = log.read_text(encoding="utf-8", errors="replace") if log.exists() else ""
            raise RuntimeError(f"{error}\n{detail}") from error
        yield port
    finally:
        status = run(server / "pg_ctl", "-D", data, "status", must_pass=False)
        if status.returncode == 0:
            try:
                run(server / "pg_ctl", "-D", data, "-m", "fast", "-w", "-t", "20", "stop")
            except RuntimeError:
                run(server / "pg_ctl", "-D", data, "-m", "immediate", "-w", "-t", "20", "stop")
                raise


def verify(server, client, root):
    # Do not let a learner's usual client environment select a database or service.
    env = {name: value for name, value in os.environ.items() if not name.startswith("PG")}
    env.update(LC_ALL="C", PGCONNECT_TIMEOUT="5")

    def run(tool, *args, must_pass=True, password=None, stdin=None):
        command_env = {**env, "PGPASSWORD": password} if password is not None else env
        result = subprocess.run([str(tool), *map(str, args)], cwd=root, env=command_env, text=True,
                                input=stdin, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                timeout=60, check=False)
        if must_pass and result.returncode:
            raise RuntimeError(f"{Path(tool).name} exited with {result.returncode}:\n{result.stdout}")
        return result

    admin_password = secrets.token_hex(24)
    backup_password = secrets.token_hex(24)

    def sql(port, query):
        # Use stdin so the synthetic role's password is not included in the process arguments.
        return run(client / "psql", "-X", "-w", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1",
                   "-h", "127.0.0.1", "-p", port, "-U", "training_admin", "-d", "postgres",
                   stdin=query + "\n", password=admin_password).stdout.strip()

    for bin_dir, tools in [(server, ("initdb", "postgres", "pg_ctl")),
                           (client, ("psql", "pg_basebackup", "pg_verifybackup", "pg_waldump"))]:
        for tool in tools:
            version = run(bin_dir / tool, "--version").stdout.strip()
            if "PostgreSQL) 17." not in version:
                raise RuntimeError(f"Expected PostgreSQL 17 for {tool}, got {version!r}")

    data = root / "source"
    archive = root / "physical-archive"
    password_file = root / "init-password"
    password_file.write_text(admin_password + "\n", encoding="utf-8")
    password_file.chmod(0o600)
    run(server / "initdb", "--no-locale", "--encoding=UTF8", "--data-checksums",
        "--auth-local=reject", "--auth-host=scram-sha-256", "--username=training_admin",
        "--pwfile", password_file, "-D", data)
    password_file.unlink()

    row_query = "SELECT string_agg(name || ':' || balance, ',' ORDER BY name) FROM stock;"
    expected = "available:80,reserved:20"
    with cluster(server, run, data, root / "source.log") as port:
        assert sql(port, "SHOW data_directory;") == str(data)
        assert sql(port, "SHOW listen_addresses;") == "127.0.0.1"
        sql(port, f"CREATE ROLE training_backup WITH REPLICATION LOGIN PASSWORD '{backup_password}';"
                  "CREATE TABLE stock(name text PRIMARY KEY, balance integer NOT NULL);"
                  "INSERT INTO stock VALUES ('available', 80), ('reserved', 20);"
                  "CREATE TABLE backup_markers(label text PRIMARY KEY);"
                  "INSERT INTO backup_markers VALUES ('before-backup');")
        relation = sql(port, "SELECT pg_relation_filepath('stock');")
        assert sql(port, row_query) == expected
        run(client / "pg_basebackup", "-h", "127.0.0.1", "-p", port, "-U", "training_backup", "-w",
            "--format=plain", "--wal-method=stream", "--manifest-checksums=SHA256",
            "--checkpoint=fast", "--label=training-physical", "-D", archive,
            password=backup_password)
        # Commit only after pg_basebackup has finished streaming the required WAL.
        sql(port, "BEGIN; UPDATE stock SET balance = 65 WHERE name = 'available';"
                  "UPDATE stock SET balance = 35 WHERE name = 'reserved';"
                  "INSERT INTO backup_markers VALUES ('after-backup'); COMMIT;")
        assert sql(port, row_query) == "available:65,reserved:35"
        assert sql(port, "SELECT label FROM backup_markers ORDER BY label;") == (
            "after-backup\nbefore-backup"
        )

    manifest = json.loads((archive / "backup_manifest").read_text(encoding="utf-8"))
    assert manifest["WAL-Ranges"], "the manifest must record the WAL needed for recovery"
    assert any(row["Path"] == relation and row["Checksum-Algorithm"] == "SHA256"
               for row in manifest["Files"]), "the seeded relation must be manifest-protected"
    run(client / "pg_verifybackup", archive)  # Keep version-specific WAL validation enabled.

    # A same-size corruption defeats a size-only check. Never boot the rejected copy.
    damaged = root / "damaged"
    shutil.copytree(archive, damaged)
    with (damaged / relation).open("r+b") as handle:
        byte = handle.read(1)
        assert byte
        handle.seek(0)
        handle.write(bytes([byte[0] ^ 1]))
    rejected = run(client / "pg_verifybackup", damaged, must_pass=False)
    assert rejected.returncode != 0 and "checksum mismatch" in rejected.stdout
    assert relation in rejected.stdout, rejected.stdout

    restore = root / "restore"
    shutil.copytree(archive, restore)
    run(client / "pg_verifybackup", restore)
    with cluster(server, run, restore, root / "restore.log") as port:
        assert sql(port, "SHOW data_directory;") == str(restore)
        assert sql(port, "SELECT pg_is_in_recovery();") == "f"
        assert sql(port, row_query) == expected
        assert sql(port, "SELECT sum(balance) FROM stock;") == "100"
        assert sql(port, "SELECT label FROM backup_markers;") == "before-backup"

    print("PASS: WAL and manifest verified; same-size damage rejected before startup.")
    print("PASS: fresh restore recovered available:80,reserved:20 (total 100), only before-backup.")


def main():
    if not __debug__:
        raise SystemExit("Run with Python assertions enabled (without -O or PYTHONOPTIMIZE).")
    if sys.platform != "linux" or os.geteuid() == 0:
        raise SystemExit("Use a non-root Linux user; only private temporary clusters are supported.")
    server = binaries("TRAINING_PG_BIN")
    client = binaries("TRAINING_PG_CLIENT_BIN", default=server)
    with tempfile.TemporaryDirectory(prefix="training-pg-backup-", dir="/tmp") as temporary:
        verify(server, client, Path(temporary))


if __name__ == "__main__":
    main()
