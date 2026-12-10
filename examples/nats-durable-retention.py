"""Verify scoped NATS JetStream reconnect/retention against an owned Docker broker."""
import asyncio
import socket
import subprocess
import uuid

import nats
from nats.js.api import AckPolicy, ConsumerConfig, DiscardPolicy, RetentionPolicy, StorageType, StreamConfig

IMAGE = "docker.io/library/nats:2.11.8-alpine@sha256:71092f77d707a4a81b12aca5096d6b2d2e07ad16aa57c84066940a17af74f61a"
STREAM = "TICKETS"
SUBJECT = "lab.ticket.created"


def require(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def docker(*args, timeout=20):
    return subprocess.run(
        ["docker", *args], check=True, capture_output=True, text=True, timeout=timeout
    ).stdout.strip()


def binding(container):
    host, port = docker("port", container, "4222/tcp").rsplit(":", 1)
    require(host == "127.0.0.1" and port.isdecimal(), "Expected one loopback mapping")
    return port


async def connect(port, **callbacks):
    return await asyncio.wait_for(
        nats.connect(
            f"nats://127.0.0.1:{port}", connect_timeout=1,
            reconnect_time_wait=0.25, max_reconnect_attempts=40, **callbacks,
        ), timeout=12,
    )


async def route_and_recover(container, port):
    disconnected = asyncio.Event()
    reconnected = asyncio.Event()

    async def on_disconnect():
        disconnected.set()

    async def on_reconnect():
        reconnected.set()

    async def on_error(_):
        # Initial connect is bounded; runtime reconnect is verified via its callback.
        pass

    client = await connect(
        port, disconnected_cb=on_disconnect, reconnected_cb=on_reconnect,
        error_cb=on_error,
    )
    try:
        js = client.jetstream(timeout=3)
        await js.add_stream(config=StreamConfig(
            name=STREAM, subjects=[SUBJECT], retention=RetentionPolicy.LIMITS,
            storage=StorageType.FILE, discard=DiscardPolicy.OLD, max_msgs=3, max_bytes=65536,
            max_msg_size=1024,
        ))
        durable = await js.pull_subscribe(
            SUBJECT, durable="worker", stream=STREAM,
            config=ConsumerConfig(ack_policy=AckPolicy.EXPLICIT),
        )
        for number in (1, 2):
            data = f"ticket-{number}".encode()
            ack = await js.publish(SUBJECT, data, stream=STREAM)
            require((ack.stream, ack.seq) == (STREAM, number), "Unexpected publish receipt")
            (item,) = await durable.fetch(1, timeout=3)
            require(item.data == data, "Unexpected live delivery")
            await item.ack_sync(timeout=3)

        # This is a real core NATS publish, not a rejected client-side argument.
        await client.publish("lab.ticket.updated", b"not-routed")
        await client.flush(timeout=3)
        before = await js.stream_info(STREAM)
        require((before.state.messages, before.state.last_seq) == (2, 2),
                "An unmatched subject appeared in the stream")
        for number in (3, 4, 5):
            ack = await js.publish(SUBJECT, f"ticket-{number}".encode(), stream=STREAM)
            require((ack.stream, ack.seq) == (STREAM, number), "Unexpected publish sequence")
        retained = await js.stream_info(STREAM)
        require((retained.state.messages, retained.state.first_seq, retained.state.last_seq)
                == (3, 3, 5), "Expected discard-old count window [3, 4, 5]")
        print("Routing: only the configured subject was stored; retained window is 3-5.")

        await asyncio.to_thread(docker, "stop", "-t", "5", container)
        await asyncio.wait_for(disconnected.wait(), timeout=8)
        require(not reconnected.is_set() and not client.is_connected,
                "Client must observe a real disconnect while broker is stopped")
        await asyncio.to_thread(docker, "start", container)
        require(await asyncio.to_thread(binding, container) == port,
                "Docker changed the ephemeral port; cannot verify same-client reconnect")
        await asyncio.wait_for(reconnected.wait(), timeout=12)

        state = await js.stream_info(STREAM)
        require((state.state.messages, state.state.first_seq, state.state.last_seq)
                == (3, 3, 5), "File-backed retained stream changed after restart")
        info = await js.consumer_info(STREAM, "worker")
        require(info.ack_floor.stream_seq == 2, "Expected durable acknowledgement floor 2")
        for number in (3, 4, 5):
            (item,) = await durable.fetch(1, timeout=3)
            check_delivery(item, number)
            await item.ack_sync(timeout=3)
        final = await js.consumer_info(STREAM, "worker")
        require(final.ack_floor.stream_seq == 5 and final.num_pending == 0,
                "Expected resumed consumer to acknowledge all retained tickets")
        print("Reconnect: same client resumed the durable consumer after broker restart.")

        replay = await connect(port)
        try:
            replay_js = replay.jetstream(timeout=3)
            reader = await replay_js.pull_subscribe(SUBJECT, durable="replay", stream=STREAM)
            for number in (3, 4, 5):
                (item,) = await reader.fetch(1, timeout=3)
                check_delivery(item, number)
                await item.ack_sync(timeout=3)
            reader_state = await replay_js.consumer_info(STREAM, "replay")
            require(reader_state.ack_floor.stream_seq == 5 and reader_state.num_pending == 0,
                    "Expected exactly the retained stream on fresh replay")
        finally:
            await replay.close()
        print("Independent client: replayed exactly 3, 4, 5 even after worker acknowledgements.")
    finally:
        await client.close()


def check_delivery(item, expected):
    require(
        (item.subject, item.data, item.metadata.sequence.stream)
        == (SUBJECT, f"ticket-{expected}".encode(), expected),
        f"Expected exact subject, payload and stream sequence for ticket {expected}",
    )


def main():
    suffix = uuid.uuid4().hex
    container = f"training-nats-{suffix}"
    volume = f"{container}-data"
    docker("image", "inspect", IMAGE)
    # Ask the OS for a free loopback port, then give Docker the explicit
    # number so it cannot change across restarts. A concurrent bind fails startup.
    with socket.socket() as candidate:
        candidate.bind(("127.0.0.1", 0))
        port = str(candidate.getsockname()[1])
    docker("volume", "create", volume)
    try:
        docker(
            "create", "--name", container, "--pull", "never",
            "--publish", f"127.0.0.1:{port}:4222",
            "--memory", "128m", "--cpus", "1", "--pids-limit", "64",
            "--mount", f"type=volume,source={volume},target=/data",
            IMAGE, "-js", "-sd", "/data",
        )
        try:
            docker("start", container)
            require(binding(container) == port, "Docker did not publish the requested port")
            asyncio.run(route_and_recover(container, port))
        finally:
            docker("rm", "-f", container)
    finally:
        docker("volume", "rm", volume)
    print("Owned container and volume removed.")


if __name__ == "__main__":
    main()
