"""A bounded, fail-closed batch collector built with real asyncio TaskGroup."""

import asyncio


async def collect(sources, inspect, *, workers=3, budget=2.0):
    """Inspect synthetic sources; return input-ordered statuses only on full success."""
    if type(workers) is not int or not 1 <= workers <= 16:
        raise ValueError("workers must be in 1..16")
    if type(budget) not in (float, int) or not 0 < budget <= 30:
        raise ValueError("budget must be in (0, 30] seconds")
    if not isinstance(sources, (tuple, list)) or len(sources) > 256 or any(
        not isinstance(source, str) or not 1 <= len(source) <= 80 for source in sources
    ):
        raise ValueError("up to 256 source names of 1..80 characters are required")
    sources = tuple(sources)
    if len(set(sources)) != len(sources):
        raise ValueError("source names must be unique")

    pending = iter(enumerate(sources))
    result = [None] * len(sources)

    async def worker():
        # Only one coroutine can advance the shared synchronous iterator at a time.
        # The first await is after the current item was assigned to this worker.
        for index, source in pending:
            status = await inspect(source)
            if status not in ("available", "degraded"):
                raise ValueError(f"Invalid status for {source}")
            result[index] = status

    async with asyncio.timeout(budget):
        async with asyncio.TaskGroup() as group:
            for _ in range(min(workers, len(sources))):
                group.create_task(worker())
    # TaskGroup does not treat a child raising CancelledError as a failed group.
    # Never return a partial report even in that case.
    if any(status is None for status in result):
        raise RuntimeError("Collector worker was cancelled before completing the report")
    return list(zip(sources, result))
