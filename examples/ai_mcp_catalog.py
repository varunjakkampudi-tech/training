"""Offline subset of MCP 2025-11-25; no transport or SDK conformance claim."""
VERSION = "2025-11-25"
TOOL = "catalog_lookup"


class Stopped(ValueError):
    pass


class Catalog:
    def __init__(self, latency_ms=5):
        self.phase = "new"
        self.latency_ms = latency_ms
        self.reads = 0
        self.calls = 0

    def initialize(self):
        if self.phase != "new":
            raise Stopped("already initialized")
        self.phase = "negotiated"
        return {"protocolVersion": VERSION, "capabilities": {"tools": {}}}

    def initialized(self):
        if self.phase != "negotiated":
            raise Stopped("negotiate first")
        self.phase = "ready"

    def check_ready(self):
        if self.phase != "ready":
            raise Stopped("connection not ready")

    def list_tools(self):
        self.check_ready()
        return [{"name": TOOL, "inputSchema": {
            "type": "object", "properties": {"sku": {"enum": ["BK-01"]}},
            "required": ["sku"], "additionalProperties": False,
        }}]

    def call(self, name, arguments, remaining_ms):
        self.check_ready()
        if name != TOOL or arguments != {"sku": "BK-01"}:
            raise Stopped("server rejected input")
        self.calls += 1
        if self.latency_ms >= remaining_ms:
            raise Stopped("deadline reached")
        self.reads += 1
        return {"structuredContent": {"title": "Pocket Atlas"}}

    def close(self):
        self.phase = "closed"


class Host:
    def __init__(self, server, can_read):
        self.server = server
        self.can_read = can_read
        self.remaining_calls = 1

    def connect(self):
        negotiation = self.server.initialize()
        if (negotiation["protocolVersion"] != VERSION
                or "tools" not in negotiation["capabilities"]):
            self.server.close()
            raise Stopped("incompatible peer")
        self.server.initialized()
        if TOOL not in {entry["name"] for entry in self.server.list_tools()}:
            self.server.close()
            raise Stopped("lookup unavailable")

    def lookup(self, sku):
        if not self.can_read:
            raise Stopped("host policy denied")
        if not self.remaining_calls:
            raise Stopped("call budget exhausted")
        self.remaining_calls -= 1
        return self.server.call(TOOL, {"sku": sku}, remaining_ms=10)


def main():
    server = Catalog()
    host = Host(server, can_read=True)
    try:
        host.connect()
        print(host.lookup("BK-01")["structuredContent"]["title"])
        try:
            host.lookup("BK-01")
        except Stopped as error:
            print(error)
        print(f"calls={server.calls}; reads={server.reads}")
    finally:
        server.close()


if __name__ == "__main__":
    main()
