import unittest
from unittest.mock import Mock

from recognition_fixture import MealRecognizer
from startup_diagnostics import StartupTrace


class StartupDiagnosticsTests(unittest.TestCase):
    def test_failed_phase_is_reported_and_removed_from_active_phases(self):
        logger = Mock()
        trace = StartupTrace(logger)
        with self.assertRaisesRegex(ValueError, "fixture"):
            with trace.phase("model_constructor"):
                raise ValueError("fixture")
        self.assertEqual(trace.active, {})
        self.assertEqual(trace.completed["model_constructor"], 1)
        self.assertEqual(logger.info.call_args.args[-1], False)
        self.assertTrue(callable(MealRecognizer.recognize))
