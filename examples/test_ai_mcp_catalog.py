import unittest

from ai_mcp_catalog import Catalog, Host, Stopped, TOOL


class CatalogLabTests(unittest.TestCase):
    def test_lifecycle(self):
        server = Catalog()
        with self.assertRaisesRegex(Stopped, "not ready"):
            server.list_tools()
        server.initialize()
        with self.assertRaisesRegex(Stopped, "not ready"):
            server.call(TOOL, {"sku": "BK-01"}, 10)
        server.initialized()
        self.assertEqual(server.list_tools()[0]["name"], TOOL)
        server.close()
        with self.assertRaisesRegex(Stopped, "not ready"):
            server.list_tools()
        self.assertEqual(server.reads, 0)

    def test_version_mismatch_closes_peer(self):
        class IncompatibleCatalog(Catalog):
            def initialize(self):
                return {**super().initialize(), "protocolVersion": "incompatible"}

        server = IncompatibleCatalog()
        with self.assertRaisesRegex(Stopped, "incompatible"):
            Host(server, can_read=True).connect()
        self.assertEqual((server.phase, server.reads), ("closed", 0))

    def test_discovery_does_not_grant_permission(self):
        server = Catalog()
        host = Host(server, can_read=False)
        host.connect()
        with self.assertRaisesRegex(Stopped, "denied"):
            host.lookup("BK-01")
        self.assertEqual((server.calls, server.reads), (0, 0))

    def test_invalid_input_is_rejected_at_server(self):
        server = Catalog()
        Host(server, can_read=True).connect()
        with self.assertRaisesRegex(Stopped, "rejected"):
            server.call(TOOL, {"sku": "BK-01", "extra": True}, 10)
        self.assertEqual(server.reads, 0)

    def test_one_successful_call_then_stop(self):
        server = Catalog()
        host = Host(server, can_read=True)
        host.connect()
        self.assertEqual(host.lookup("BK-01"), {"structuredContent": {"title": "Pocket Atlas"}})
        with self.assertRaisesRegex(Stopped, "budget"):
            host.lookup("BK-01")
        self.assertEqual((server.calls, server.reads), (1, 1))

    def test_deadline_burns_attempt_without_retry(self):
        server = Catalog(latency_ms=10)
        host = Host(server, can_read=True)
        host.connect()
        with self.assertRaisesRegex(Stopped, "deadline"):
            host.lookup("BK-01")
        with self.assertRaisesRegex(Stopped, "budget"):
            host.lookup("BK-01")
        self.assertEqual((server.calls, server.reads), (1, 0))
