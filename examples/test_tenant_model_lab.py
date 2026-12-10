import sqlite3
import unittest

from tenant_model_lab import SeparateDatabases, SharedRows, read_task


class TenantModelTests(unittest.TestCase):
    def stores(self):
        def open_db():
            db = sqlite3.connect(":memory:")
            self.addCleanup(db.close)
            return db

        shared = open_db()
        dedicated = {account: open_db() for account in ("orchard", "harbor")}
        return (
            ("shared rows", SharedRows(shared), (shared,)),
            ("separate databases", SeparateDatabases(dedicated), tuple(dedicated.values())),
        )

    def test_one_actor_resolves_two_accounts_with_the_same_task_identifier(self):
        for model, store, _ in self.stores():
            with self.subTest(model=model):
                self.assertEqual(read_task(store, "sam", "orchard", 7), "Pack apples")
                self.assertEqual(read_task(store, "sam", "harbor", 7), "Check the dock")

    def test_denied_scope_never_runs_a_storage_query(self):
        for model, store, databases in self.stores():
            with self.subTest(model=model):
                queries = []
                for db in databases:
                    db.set_trace_callback(queries.append)
                self.assertEqual(read_task(store, "lee", "orchard", 7), "Pack apples")
                self.assertEqual(len(queries), 1)
                queries.clear()
                for actor, account in (("lee", "harbor"), ("lee", None), ("sam", "unknown"), ("unknown", "orchard")):
                    with self.subTest(actor=actor, account=account):
                        with self.assertRaises(PermissionError):
                            read_task(store, actor, account, 7)
                self.assertEqual(queries, [])

    def test_authorized_missing_task_is_distinct_from_denied_account(self):
        for model, store, _ in self.stores():
            with self.subTest(model=model):
                self.assertIsNone(read_task(store, "sam", "orchard", 999))
                self.assertEqual(read_task(store, "sam", "orchard", 8), "Count baskets")
                self.assertIsNone(read_task(store, "sam", "harbor", 8))