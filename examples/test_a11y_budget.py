import unittest

from check_a11y_budget import MAX_PAGE_BYTES, check_page

GOOD = (
    '<html lang="en"><head><title>Course</title>'
    '<meta name="viewport" content="width=device-width"></head>'
    '<body><h1>Course</h1><img src="x.png" alt="Diagram">'
    '<a href="index.html">Home</a></body></html>'
)


class A11yBudgetGateTests(unittest.TestCase):
    def test_good_page_passes(self):
        self.assertEqual(check_page("ok.html", GOOD, 1000), [])

    def test_missing_basics_are_reported(self):
        issues = check_page("bad.html", "<html><body><p>hi</p></body></html>", 100)
        joined = " ".join(issues)
        self.assertIn("lang", joined)
        self.assertIn("title", joined)
        self.assertIn("viewport", joined)
        self.assertIn("<h1>", joined)

    def test_image_without_alt_and_duplicate_ids(self):
        page = GOOD.replace('alt="Diagram"', "").replace(
            "</body>", '<p id="a"></p><p id="a"></p></body>'
        )
        joined = " ".join(check_page("bad.html", page, 100))
        self.assertIn("without alt", joined)
        self.assertIn("duplicate element ids", joined)

    def test_size_budget(self):
        issues = check_page("big.html", GOOD, MAX_PAGE_BYTES + 1)
        self.assertTrue(any("exceeds budget" in issue for issue in issues))


if __name__ == "__main__":
    unittest.main()
