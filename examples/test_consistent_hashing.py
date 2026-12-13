"""Deterministic local experiment; no routing, storage or service is contacted."""
import hashlib
import unittest
from bisect import bisect_left
from collections import Counter


def hash64(label):
    return int.from_bytes(hashlib.sha256(label.encode("utf-8")).digest()[:8], "big")


KEYS = tuple(hash64(f"synthetic-item:{i}") for i in range(10_000))


def ring(nodes, vnodes=128):
    """Use stable labels; adding a node must not rehash old tokens."""
    return sorted((hash64(f"owner:{node}:{index}"), node)
                  for node in nodes for index in range(vnodes))


def route(tokens, keys):
    positions, owners = zip(*tokens)
    return [owners[bisect_left(positions, key) % len(owners)] for key in keys]


def moved(previous, current):
    return sum(a != b for a, b in zip(previous, current, strict=True))


class ConsistentHashingLab(unittest.TestCase):
    def test_exact_boundaries_and_wrap(self):
        self.assertEqual(route([(20, "a"), (70, "b")], [0, 20, 21, 70, 71]),
                         ["a", "a", "b", "b", "a"])

    def test_join_and_leave_only_change_affected_keys(self):
        nodes = ("a", "b", "c")
        before = route(ring(nodes), KEYS)
        after = route(ring((*nodes, "d")), KEYS)
        self.assertTrue(all(a == b or b == "d"
                            for a, b in zip(before, after, strict=True)))
        self.assertEqual(moved(before, after), after.count("d"))

        remaining = route(ring(("a", "c", "d")), KEYS)
        self.assertTrue(all(a == b or a == "b"
                            for a, b in zip(after, remaining, strict=True)))
        self.assertEqual(moved(after, remaining), after.count("b"))

    def test_modulo_comparison_and_hot_key_limit(self):
        modulo_moves = moved([key % 3 for key in KEYS], [key % 4 for key in KEYS])
        owners = route(ring(("a", "b", "c")), KEYS)
        expanded = ring(("a", "b", "c", "d"))
        ring_moves = moved(owners, route(expanded, KEYS))
        self.assertLess(ring_moves, modulo_moves)

        hot_traffic = Counter(route(expanded, [KEYS[0]] * 1_000))
        self.assertEqual(list(hot_traffic.values()), [1_000])


if __name__ == "__main__":
    keys = KEYS
    old = route(ring(("a", "b", "c")), keys)
    new = route(ring(("a", "b", "c", "d")), keys)
    removed = route(ring(("a", "c", "d")), keys)
    print(f"3 → 4 owners: modulo moved "
          f"{moved([key % 3 for key in keys], [key % 4 for key in keys])} keys; "
          f"ring moved {moved(old, new)} keys.", flush=True)
    print(f"Remove b: {moved(new, removed)} ring keys moved; "
          "a repeated hot key still has one owner.", flush=True)
    unittest.main()
