import unittest

from aws_alb_startup import run


class StartupProbeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = run()

    def test_liveness_does_not_prove_readiness(self):
        self.assertEqual(self.report["before_live"], 200)
        self.assertEqual(self.report["before_ready"], 503)

    def test_readiness_recovers(self):
        self.assertEqual(self.report["after_ready"], 200)

    def test_wrong_path_stays_wrong_after_startup(self):
        self.assertEqual(self.report["wrong_path_before"], 404)
        self.assertEqual(self.report["wrong_path_after"], 404)
