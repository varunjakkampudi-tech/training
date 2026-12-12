"""Observe a removed log's inode lifetime using only a private Linux temp directory."""

import os
from pathlib import Path
import sys
import tempfile

# Bounded synthetic bytes; the lab never opens or modifies an existing user log.
RECORD = b"training: checkout request completed\n"
OLD_DATA = RECORD * 4096
NEW_DATA = b"training: reopened log\n"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise RuntimeError(message)


def run_lab() -> dict[str, int | bool]:
    with tempfile.TemporaryDirectory(prefix="training-open-log-") as temporary:
        log = Path(temporary) / "app.log"
        log.write_bytes(OLD_DATA)
        with log.open("rb") as reader:
            before = os.fstat(reader.fileno())
            fd_path = Path("/proc/self/fd") / str(reader.fileno())
            # The observer never opens fd_path for reading. Opening it would add a reference.
            require(before.st_nlink == 1, "Expected exactly one pathname before unlink")
            log.unlink()
            require(not log.exists(), "The log name should disappear from lookup")
            retained = os.fstat(reader.fileno())
            seen = fd_path.stat()
            require(retained.st_nlink == 0, "Expected the old inode to have no directory links")
            require(
                (seen.st_dev, seen.st_ino) == (retained.st_dev, retained.st_ino)
                == (before.st_dev, before.st_ino),
                "The descriptor must still reference the original inode",
            )
            # Many Linux filesystems annotate the fd symlink with "(deleted)";
            # inode identity and link count are the checks, not that presentation.
            deleted_label = os.readlink(fd_path).endswith(" (deleted)")

            with log.open("xb") as replacement:
                replacement.write(NEW_DATA)
                new_file = os.fstat(replacement.fileno())
                require(
                    (new_file.st_dev, new_file.st_ino) != (retained.st_dev, retained.st_ino),
                    "Recreated pathname must point to another inode",
                )
            require(log.read_bytes() == NEW_DATA, "The replacement has the wrong bytes")
            require(reader.read() == OLD_DATA, "The old descriptor lost its contents")

        try:
            os.readlink(fd_path)
        except FileNotFoundError:
            fd_closed = True
        else:
            raise RuntimeError("The lab's old descriptor is still open")

        return {
            "old_links_after_unlink": retained.st_nlink,
            "old_bytes_after_unlink": retained.st_size,
            "old_allocated_bytes_reported": retained.st_blocks * 512,
            "new_bytes": len(NEW_DATA),
            "proc_deleted_label": deleted_label,
            "old_fd_closed": fd_closed,
        }


def main() -> int:
    if sys.platform != "linux" or not Path("/proc/self/fd").is_dir():
        print("Requires Linux with procfs mounted; no lab files written.", file=sys.stderr)
        return 77
    for key, value in run_lab().items():
        print(f"{key}={value}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
