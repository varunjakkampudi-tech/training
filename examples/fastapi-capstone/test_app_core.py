import unittest
from app_core import ApiError, create_item


class TestAppCore(unittest.TestCase):
    def test_create_item_happy_path(self):
        store = []
        out = create_item({"name": "book", "price": 100, "qty": 2}, "t1", {"t1": "user-a"}, store)
        self.assertEqual(out["owner"], "user-a")
        self.assertEqual(len(store), 1)

    def test_unauthorized_and_validation(self):
        with self.assertRaises(ApiError) as ctx:
            create_item({"name": "book", "price": 1}, None, {}, [])
        self.assertEqual(ctx.exception.status, 401)
        with self.assertRaises(ApiError) as ctx:
            create_item({"name": "", "price": 1}, "t1", {"t1": "u"}, [])
        self.assertEqual(ctx.exception.status, 422)


if __name__ == "__main__":
    unittest.main()
