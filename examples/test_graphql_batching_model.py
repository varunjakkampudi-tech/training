"""Deterministic resolver/data-source model, not a GraphQL runtime."""
import unittest


class Source:
    def __init__(self, rows):
        self.rows = rows
        self.calls = []

    def fetch(self, tenant, ids):
        self.calls.append((tenant, tuple(ids)))
        # Model a source returning rows in its own order, omitting misses.
        return [(key, value) for key, value in sorted(self.rows[tenant].items())
                if key in ids]


class RequestAuthors:
    def __init__(self, source, tenant):
        self.source = source
        self.tenant = tenant
        self.cache = {}

    def resolve_siblings(self, ids):
        unknown = tuple(dict.fromkeys(key for key in ids if key not in self.cache))
        if unknown:
            rows = dict(self.source.fetch(self.tenant, unknown))
            self.cache.update((key, rows.get(key)) for key in unknown)
        return [self.cache[key] for key in ids]


class BatchingTest(unittest.TestCase):
    def setUp(self):
        self.source = Source({"a": {1: "Ada", 2: "Grace"}, "b": {2: "Lin"}})

    def test_naive_and_batched_have_same_order_missing_values_and_duplicates(self):
        ids = [2, 99, 1, 2]
        naive = [dict(self.source.fetch("a", [key])).get(key) for key in ids]
        self.assertEqual(len(self.source.calls), 4)
        self.source.calls.clear()

        loader = RequestAuthors(self.source, "a")
        self.assertEqual(loader.resolve_siblings(ids), ["Grace", None, "Ada", "Grace"])
        self.assertEqual(loader.resolve_siblings(ids), naive)
        self.assertEqual(self.source.calls, [("a", (2, 99, 1))])

    def test_same_id_is_independent_across_two_request_loaders(self):
        first = RequestAuthors(self.source, "a")
        second = RequestAuthors(self.source, "b")
        self.assertEqual(first.resolve_siblings([2]), ["Grace"])
        self.assertEqual(second.resolve_siblings([2]), ["Lin"])
        self.assertEqual(self.source.calls, [("a", (2,)), ("b", (2,))])

    def test_empty_sibling_set_does_not_fetch(self):
        self.assertEqual(RequestAuthors(self.source, "a").resolve_siblings([]), [])
        self.assertEqual(self.source.calls, [])
