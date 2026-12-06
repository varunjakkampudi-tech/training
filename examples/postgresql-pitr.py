"""Verify PostgreSQL point-in-time recovery in a disposable, offline container."""
import subprocess
from uuid import uuid4

IMAGE = "postgres@sha256:00bc86618629af00d2937fdc5a5d63db3ff8450acf52f0636ec813c7f4902929"

LAB = r"""
set -euo pipefail
export LC_ALL=C
work=$(mktemp -d /lab/pitr.XXXXXX)
cd "$work"
mkdir archive primary_sock recovery_sock
trap 'pg_ctl -D restored -m fast stop >/dev/null 2>&1 || :; pg_ctl -D primary -m fast stop >/dev/null 2>&1 || :' EXIT

# Trust is restricted to private Unix sockets in this disposable container.
initdb -D primary --auth-local=trust --auth-host=reject --no-locale >/dev/null
cat >>primary/postgresql.conf <<EOF
listen_addresses = ''
unix_socket_directories = '$work/primary_sock'
wal_level = replica
archive_mode = on
archive_command = 'if test -f "$work/archive/%f"; then cmp -s "%p" "$work/archive/%f"; else cp "%p" "$work/archive/%f.tmp" && mv "$work/archive/%f.tmp" "$work/archive/%f"; fi'
EOF
pg_ctl -D primary -l primary.log -w -t 15 start >/dev/null
src() { psql -X -qAt -v ON_ERROR_STOP=1 -h "$work/primary_sock" -d postgres "$@"; }
dst() { psql -X -qAt -v ON_ERROR_STOP=1 -h "$work/recovery_sock" -d postgres "$@"; }

src -c "CREATE TABLE bookings(id integer PRIMARY KEY); INSERT INTO bookings VALUES (1);"
pg_basebackup -h "$work/primary_sock" -D base -X stream >/dev/null
pg_verifybackup base >/dev/null
src -c 'SELECT pg_switch_wal()' >/dev/null
src -c 'INSERT INTO bookings VALUES (2);'
target=$(src -c "SELECT pg_create_restore_point('before_incident');")
target_segment=$(src -c "SELECT pg_walfile_name('$target'::pg_lsn)")
src -c 'SELECT pg_switch_wal()' >/dev/null
src -c 'INSERT INTO bookings VALUES (3);'
src -c 'DELETE FROM bookings; INSERT INTO bookings VALUES (999);'
test "$(src -c 'SELECT string_agg(id::text, chr(44) ORDER BY id) FROM bookings')" = 999
damage_segment=$(src -c 'SELECT pg_walfile_name(pg_current_wal_insert_lsn())')
test "$target_segment" != "$damage_segment"
src -c 'SELECT pg_switch_wal()' >/dev/null

# Verify both the exact target segment and a distinct post-target segment exist.
archived() { test -f "primary/pg_wal/archive_status/$1.done" && test -s "archive/$1"; }
for attempt in $(seq 1 60); do
    archived "$target_segment" && archived "$damage_segment" && break
    sleep 0.25
done
archived "$target_segment" && archived "$damage_segment"
pg_ctl -D primary -m fast -w -t 15 stop >/dev/null

start_ms=$(date +%s%3N)
cp -a base restored
cat >>restored/postgresql.conf <<EOF
unix_socket_directories = '$work/recovery_sock'
archive_mode = off
restore_command = 'cp "$work/archive/%f" "%p"'
recovery_target_name = 'before_incident'
recovery_target_timeline = 'current'
recovery_target_action = 'promote'
EOF
touch restored/recovery.signal
pg_ctl -D restored -l recovery.log -w -t 20 start >/dev/null || { cat recovery.log >&2; exit 1; }
rows=$(dst -c 'SELECT string_agg(id::text, chr(44) ORDER BY id) FROM bookings')
test "$rows" = 1,2
test "$(dst -c 'SELECT pg_is_in_recovery()')" = f
grep -q 'recovery stopping at restore point "before_incident"' recovery.log
end_ms=$(date +%s%3N)
printf 'PASS: named target at WAL %s; recovered rows %s; excluded later valid row 3 and destructive row 999.\n' "$target" "$rows"
printf 'Measured restore-to-verified-query: %s ms (isolated lab). Recovery-point loss: one known eligible write after the target.\n' "$((end_ms - start_ms))"

pg_ctl -D restored -m fast -w -t 15 stop >/dev/null

# Replay from the same verified backup without external WAL. PostgreSQL
# must refuse to claim the named recovery point was reached.
cp -a base incomplete
cat >>incomplete/postgresql.conf <<EOF
unix_socket_directories = '$work/recovery_sock'
archive_mode = off
restore_command = 'false'
recovery_target_name = 'before_incident'
recovery_target_timeline = 'current'
recovery_target_action = 'promote'
EOF
touch incomplete/recovery.signal
if pg_ctl -D incomplete -l incomplete.log -w -t 15 start >/dev/null 2>&1; then
    echo 'Restore unexpectedly started without the archive' >&2
    pg_ctl -D incomplete -m fast stop >/dev/null
    exit 1
fi
grep -q 'recovery ended before configured recovery target was reached' incomplete.log || { cat incomplete.log >&2; exit 1; }
echo 'PASS: archive missing, PostgreSQL refused to reach the named recovery point.'
"""


def main():
    name = "training-pitr-" + uuid4().hex[:12]
    try:
        subprocess.run(
            ["docker", "run", "--rm", "--pull", "never", "--network", "none",
             "--user", "postgres", "--cap-drop", "ALL", "--name", name,
             "--tmpfs", "/lab:rw,size=512m,mode=1777", "--entrypoint", "bash",
             "-i", IMAGE, "-s"],
            input=LAB.encode("utf-8"), check=True, timeout=105,
        )
    except subprocess.TimeoutExpired as exc:
        raise SystemExit("Timed out waiting for the isolated recovery lab") from exc
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"Recovery lab failed (exit {exc.returncode})") from exc
    finally:
        subprocess.run(
            ["docker", "stop", "--time", "2", name], check=False,
            capture_output=True, timeout=15,
        )


if __name__ == "__main__":
    main()
