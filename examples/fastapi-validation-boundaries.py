from typing import Annotated
from unittest import TestCase, main

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field

app = FastAPI()
calls: list[tuple[str, int]] = []


class Reservation(BaseModel):
    quantity: Annotated[int, Field(strict=True, ge=1, le=5)]


def workspace(x_workspace: Annotated[str | None, Header()] = None) -> str:
    if x_workspace not in {"north", "south"}:
        raise HTTPException(status_code=403, detail="Workspace not available")
    return x_workspace


@app.post("/reservations", status_code=201)
def reserve(body: Reservation, scope: Annotated[str, Depends(workspace)]):
    calls.append((scope, body.quantity))
    return {"workspace": scope, "quantity": body.quantity}


class BoundaryTests(TestCase):
    def setUp(self):
        calls.clear()
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.addCleanup(app.dependency_overrides.clear)

    def submit(self, quantity, **kwargs):
        return self.client.post("/reservations", json={"quantity": quantity}, **kwargs)

    def test_validated_value_and_dependency_reach_handler(self):
        result = self.submit(3, headers={"x-workspace": "north"})
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json(), {"workspace": "north", "quantity": 3})
        self.assertEqual(calls, [("north", 3)])

    def test_invalid_value_never_reaches_handler(self):
        for invalid in ("3", True, 0, 6):
            with self.subTest(quantity=invalid):
                result = self.submit(invalid, headers={"x-workspace": "north"})
                self.assertEqual(result.status_code, 422)
                self.assertEqual(result.json()["detail"][0]["loc"], ["body", "quantity"])
        self.assertEqual(calls, [])

    def test_dependency_rejection_and_test_override(self):
        result = self.submit(3)
        self.assertEqual(result.status_code, 403)
        self.assertEqual(calls, [])
        app.dependency_overrides[workspace] = lambda: "test-scope"
        result = self.submit(3)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(calls, [("test-scope", 3)])


if __name__ == "__main__":
    main()
