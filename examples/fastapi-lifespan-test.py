"""Real FastAPI lifespan through TestClient, with an HTTPX negative control."""

import asyncio
import unittest
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient


def make_app():
    events = []

    @asynccontextmanager
    async def lifespan(app):
        events.append("startup")
        app.state.catalog = ("fictional SKU",)
        try:
            yield
        finally:
            del app.state.catalog
            events.append("shutdown")

    app = FastAPI(lifespan=lifespan)

    @app.get("/catalog")
    def catalog():
        records = getattr(app.state, "catalog", None)
        if records is None:
            raise HTTPException(status_code=503, detail="Catalog not ready")
        return {"items": records}

    return app, events


class LifespanTest(unittest.TestCase):
    def test_client_context_boots_then_releases_resource(self):
        app, events = make_app()
        with TestClient(app) as client:
            self.assertEqual(events, ["startup"])
            response = client.get("/catalog")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {"items": ["fictional SKU"]})
        self.assertEqual(events, ["startup", "shutdown"])
        self.assertFalse(hasattr(app.state, "catalog"))

    def test_asgi_transport_alone_does_not_run_lifespan(self):
        app, events = make_app()

        async def get_catalog():
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://local.test"
            ) as client:
                return await client.get("/catalog")

        self.assertEqual(asyncio.run(get_catalog()).status_code, 503)
        self.assertEqual(events, [])


if __name__ == "__main__":
    unittest.main()
