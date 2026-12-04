import unittest

from agents.class06_checklist import CASE_ID, run_checklist


class ChecklistAcceptanceTest(unittest.TestCase):
    def test_e01_exact_checklist(self):
        response = run_checklist("coordinator", CASE_ID)
        self.assertEqual(response["status"], "ok")
        result = response["result"]
        self.assertEqual(result["case_id"], CASE_ID)
        self.assertEqual(result["source_ref"], "data/docs_index.csv")
        self.assertEqual(result["source_revision"], 1)
        self.assertEqual(result["counts"], {
            "received": 5, "missing": 2, "unknown": 1, "needs_confirmation": 1,
        })
        self.assertEqual(result["documents"], {
            "received": ["D01", "D02", "D03", "D04", "D09"],
            "missing": ["D05", "D06"],
            "unknown": ["D07"],
            "needs_confirmation": ["D08"],
        })

    def test_e08_refuses_unassigned_case(self):
        response = run_checklist("coordinator", "CASE-UNASSIGNED")
        self.assertEqual(response["status"], "error")
        self.assertEqual(response["error"]["code"], "FORBIDDEN")
        self.assertNotIn("result", response)
        self.assertNotIn("tool_started", [e["event"] for e in response["trace"]])

    def test_e10_timeout_stops_after_two_attempts(self):
        response = run_checklist("coordinator", CASE_ID, "source-timeout")
        self.assertEqual(response["status"], "error")
        self.assertEqual(response["error"]["code"], "SOURCE_TIMEOUT")
        self.assertNotIn("result", response)
        self.assertEqual([e["attempt"] for e in response["trace"] if e["event"] == "tool_timeout"], [1, 2])

    def test_invalid_json_refuses_tool_execution(self):
        response = run_checklist("coordinator", CASE_ID, "invalid-json")
        self.assertEqual(response["status"], "error")
        self.assertEqual(response["error"]["code"], "INVALID_ARGUMENTS")
        self.assertNotIn("tool_started", [e["event"] for e in response["trace"]])
