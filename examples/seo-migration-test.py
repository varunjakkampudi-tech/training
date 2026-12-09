"""Run as a script: python examples/seo-migration-test.py."""
from pathlib import Path
import runpy
import unittest

lab = runpy.run_path(str(Path(__file__).with_name("seo-migration-lab.py")))


class MigrationTest(unittest.TestCase):
    def test_reference_migration(self):
        with lab["migration_site"]() as port:
            self.assertEqual(lab["audit"](port), [])
            self.assertEqual(lab["fetch"](port, "/old/boots?utm_source=sample")[1]["Location"],
                             "/shop/trail-boots")
            self.assertEqual(lab["fetch"](port, "/old/boots?variant=wide")[0], 404)
            self.assertEqual(lab["fetch"](port, "/missing")[0], 404)

    def test_faulty_release_contracts(self):
        faults = {
            "chain": "redirect /old/boots", "loop": "redirect /old/boots",
            "external": "redirect /old/boots", "canonical": "canonical /shop/trail-boots",
            "robots": "robots fixture", "noindex": "index directive /shop/trail-boots",
            "sitemap": "sitemap must include", "duplicate": "sitemap must include",
            "links": "internal links",
            "retired": "retired URL",
        }
        for fault, expected in faults.items():
            with self.subTest(fault=fault), lab["migration_site"](fault) as port:
                self.assertTrue(any(error.startswith(expected) for error in lab["audit"](port)))

    def test_probe_never_follows_an_untrusted_destination(self):
        with lab["migration_site"]("external") as port:
            status, header, _ = lab["fetch"](port, "/old/boots")
            self.assertEqual(status, 301)
            self.assertEqual(header["Location"], "https://example.invalid/shop/trail-boots")
            for outside_path in (header["Location"], "//example.invalid/resource"):
                with self.assertRaises(ValueError):
                    lab["fetch"](port, outside_path)


if __name__ == "__main__":
    unittest.main(verbosity=2)
