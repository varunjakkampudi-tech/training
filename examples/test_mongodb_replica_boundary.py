import importlib.util
from pathlib import Path, PurePosixPath
from subprocess import CompletedProcess
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "mongo_replica_fixture", Path(__file__).with_name("mongodb-replica-election.py"),
)
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


class LocalDockerBoundaryTests(unittest.TestCase):
    def test_allow_only_supported_local_transports(self):
        home = PurePosixPath("/home/student")
        for endpoint in (
            "npipe:////./pipe/dockerDesktopLinuxEngine",
            "unix:///var/run/docker.sock",
            "unix:///home/student/.docker/run/docker.sock",
        ):
            with self.subTest(endpoint=endpoint):
                self.assertTrue(fixture.local_endpoint(endpoint, home))
        for endpoint in (
            "npipe:////workstation/pipe/docker_engine", "npipe://workstation/pipe/Docker",
            "npipe:////./pipe/../docker_engine", "npipe:////./pipe/", "ssh://workstation",
            "tcp://127.0.0.1:2375", "unix:///some/other.sock",
        ):
            with self.subTest(endpoint=endpoint):
                self.assertFalse(fixture.local_endpoint(endpoint, home))

    def test_pins_every_operation_after_context_resolution(self):
        endpoint = "npipe:////./pipe/dockerDesktopLinuxEngine"
        calls = []

        def docker(*args, **kwargs):
            calls.append((args, kwargs.get("endpoint")))
            output = endpoint if args[0] == "context" else "PASS: 3 members;"
            code = 1 if args[:2] in (("rm", "-f"), ("container", "inspect")) else 0
            return CompletedProcess(args, code, output, "")

        with patch.object(fixture.os, "getenv", return_value=None), patch.object(
            fixture, "docker", side_effect=docker,
        ), patch("builtins.print"):
            fixture.main()
        self.assertEqual([args[0] for args, _ in calls], ["context", "image", "run", "rm", "container"])
        self.assertEqual([host for _, host in calls], [None, endpoint, endpoint, endpoint, endpoint])

    def test_forwards_the_pinned_endpoint_as_a_global_cli_argument(self):
        endpoint = "npipe:////./pipe/dockerDesktopLinuxEngine"
        with patch.object(fixture.subprocess, "run") as run:
            fixture.docker("image", "inspect", fixture.IMAGE, endpoint=endpoint)
        self.assertEqual(run.call_args.args[0], ["docker", "--host", endpoint, "image", "inspect", fixture.IMAGE])

    def test_remote_context_cannot_reach_mutating_commands(self):
        with patch.object(fixture.os, "getenv", return_value=None), patch.object(
            fixture, "docker", return_value=CompletedProcess([], 0, "npipe:////remote/pipe/Docker", ""),
        ) as docker, self.assertRaises(SystemExit):
            fixture.main()
        docker.assert_called_once_with("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
