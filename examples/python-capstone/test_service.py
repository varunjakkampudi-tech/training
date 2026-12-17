import unittest
from decimal import Decimal

from service import TaskService, ValidationError


class TestTaskService(unittest.TestCase):
    def test_create_validates_and_uses_decimal(self):
        svc = TaskService()
        task = svc.create("  Ship API ", "19.99")
        self.assertEqual(task.title, "Ship API")
        self.assertEqual(task.price, Decimal("19.99"))
        with self.assertRaises(ValidationError):
            svc.create("   ")
        with self.assertRaises(ValidationError):
            svc.create("x", "-1")

    def test_keyset_pagination(self):
        svc = TaskService()
        for i in range(5):
            svc.create(f"t{i}")
        page1 = svc.list_page(limit=2)
        page2 = svc.list_page(after_id=page1[-1].id, limit=2)
        self.assertEqual([t.id for t in page1], [1, 2])
        self.assertEqual([t.id for t in page2], [3, 4])

    def test_limit_bounds(self):
        with self.assertRaises(ValidationError):
            TaskService().list_page(limit=0)


if __name__ == "__main__":
    unittest.main()
