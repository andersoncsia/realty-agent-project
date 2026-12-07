"""Independent acceptance checks to run after implementing Prompt 03."""

import csv
import json
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from agents.class06_agent_loop import offline_response, run_agent_loop
from agents.class06_checklist import CASE_ID, DATA


class AgentLoopAcceptanceTest(unittest.TestCase):
    def check_round_trip(self, source, missing):
        calls = []

        def respond(payload):
            request = deepcopy(payload)
            response = offline_response(payload, case_id=CASE_ID)
            calls.append((request, deepcopy(response)))
            return response

        result = run_agent_loop(respond, "coordinator", CASE_ID, source=source)

        self.assertEqual(result["status"], "ok")
        self.assertEqual(len(calls), 2)
        (first_request, first_response), (second_request, second_response) = calls
        tool_calls = [item for item in first_response["output"] if item["type"] == "function_call"]
        self.assertEqual(len(tool_calls), 1)
        tool_call = tool_calls[0]
        self.assertEqual(tool_call["name"], "list_documents")
        self.assertTrue(tool_call["call_id"])
        feedback = result["tool_feedback"]
        self.assertEqual(feedback["type"], "function_call_output")
        self.assertEqual(feedback["call_id"], tool_call["call_id"])
        self.assertEqual(json.loads(feedback["output"]), result["result"])
        self.assertEqual(second_request["input"], [
            *first_request["input"], *first_response["output"], feedback,
        ])
        self.assertNotIn("function_call", [item["type"] for item in second_response["output"]])
        events = [item["event"] for item in result["trace"]]
        self.assertEqual(events.count("model_turn_started"), 2)
        self.assertEqual(events.count("tool_started"), 1)
        self.assertEqual(result["result"]["documents"]["missing"], missing)
        self.assertEqual(result["answer"]["missing_document_ids"], missing)

    def test_tool_result_is_delivered_to_round_two(self):
        self.check_round_trip(DATA, ["D05", "D06"])

    def test_round_two_uses_changed_source(self):
        with DATA.open(encoding="utf-8", newline="") as stream:
            reader = csv.DictReader(stream)
            fieldnames = reader.fieldnames
            rows = list(reader)
        changes = {"D05": "received", "D07": "missing"}
        for row in rows:
            row["status"] = changes.get(row["document_id"], row["status"])
        with TemporaryDirectory() as directory:
            amended = Path(directory) / "docs_index.csv"
            with amended.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=fieldnames)
                writer.writeheader()
                writer.writerows(rows)
            self.check_round_trip(amended, ["D06", "D07"])

    def test_denied_case_stops_before_model_or_tool(self):
        respond = Mock(side_effect=AssertionError("Unexpected model call"))
        result = run_agent_loop(respond, "coordinator", "CASE-UNASSIGNED")
        respond.assert_not_called()
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["error"]["code"], "FORBIDDEN")
        events = [item["event"] for item in result["trace"]]
        self.assertNotIn("model_turn_started", events)
        self.assertNotIn("tool_started", events)
