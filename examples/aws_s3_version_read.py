"""Read-only worksheet for one versioned object with synthetic bytes."""
from dataclasses import dataclass
from hashlib import sha256


@dataclass(frozen=True)
class Version:
    id: str
    payload: bytes | None  # None is an explicit marker, not an empty object.


@dataclass(frozen=True)
class Read:
    status: int
    delete_marker: bool = False
    payload: bytes | None = None


def read(versions: tuple[Version, ...], version_id: str | None = None) -> Read:
    """The fixture is a complete, newest-first history with unique IDs."""
    if version_id is None:
        version = next(iter(versions), None)
    else:
        version = next((row for row in versions if row.id == version_id), None)
    if version is None:
        return Read(404)
    if version.payload is None:
        return Read(404 if version_id is None else 405, delete_marker=True)
    return Read(200, payload=version.payload)


def matches_manifest(result: Read, expected_sha256: str) -> bool:
    if result.status != 200 or result.payload is None:
        return False
    return sha256(result.payload).hexdigest() == expected_sha256
