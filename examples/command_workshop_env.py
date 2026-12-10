"""A small allowlist for CLI workshops on Linux or WSL."""
from pathlib import Path
import sys


def workshop_env(root: Path) -> dict[str, str]:
    if not sys.platform.startswith("linux"):
        raise RuntimeError("Run these command workshops inside Linux or WSL")
    home = root / "home"
    config = home / ".config"
    cache = home / ".cache"
    for directory in (home, config, cache):
        directory.mkdir(mode=0o700, exist_ok=True)
    return {
        "PATH": "/usr/bin:/bin",
        "HOME": str(home),
        "XDG_CONFIG_HOME": str(config),
        "XDG_CACHE_HOME": str(cache),
        "LC_ALL": "C",
        "TERM": "dumb",
        "LESSSECURE": "1",
        "LESSHISTFILE": "-",
        "LESSKEYIN": "/dev/null",
    }
