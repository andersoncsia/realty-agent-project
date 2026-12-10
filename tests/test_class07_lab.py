"""Independent Class 07 acceptance tests. Run without network or credentials."""

from io import BytesIO
import json
import os
from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from agents import class07_lab as cli
from agents import class07_model as model
from agents import class07_retrieval as lab

GARAGE = "D02 / INS-03 / v1"


class Class07Tests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def run_lab(self, *args, **kwargs):
        return cli.run(cli.arguments(list(args)), **kwargs)

    def test_index_can_be_rebuilt_and_received_is_not_verified(self):
        path = self.root / "index.jsonl"
        first = self.run_lab("index", "--index-path", str(path))
        again = self.run_lab("index", "--index-path", str(path))
        self.assertEqual(first, again)
        self.assertEqual(first["count"], 7)
        self.assertEqual(len(path.read_text().splitlines()), first["count"])
        records = [json.loads(line) for line in path.read_text().splitlines()]
        self.assertEqual(records, first["records"])
        self.assertEqual(len({(r["case_id"], r["source_ref"]) for r in records}), 7)
        floor = next(row for row in again["inventory"] if row["document_id"] == "D03")
        self.assertEqual(floor["status"], "received")
        self.assertEqual(floor["area"]["verification"], "unverified")

    def test_keyword_and_real_frozen_vector_comparison(self):
        compare = self.run_lab("compare")
        self.assertTrue(compare["embedding_model"].startswith("Apple NaturalLanguage"))
        self.assertEqual({sample["dimension"] for sample in compare["vector_samples"]}, {512})
        a, b = compare["rankings"]
        self.assertEqual(a["keyword_top_2"][0]["matching_terms"], ["garage", "moisture"])
        self.assertEqual(b["keyword_top_2"][0]["matching_terms"], ["the"])
        for ranking in (a, b):
            first, second = ranking["vector_top_2"]
            self.assertGreaterEqual(first["score"], second["score"])
            self.assertIn(GARAGE, {first["source_ref"], second["source_ref"]})

    def test_findings_change_when_authorized_source_changes(self):
        data = self.root / "data"
        copytree(lab.DATA, data)
        path = data / "inspection_report.md"
        before = path.read_text()
        path.write_text(before.replace("interior south wall", "interior east wall"))
        findings = self.run_lab("extract", data=data)["findings"]
        self.assertIn("remaining roof life", findings[0]["uncertainty"])
        self.assertIn("east wall", findings[1]["observation"])
        self.assertEqual(findings[1]["uncertainty"], "source is undetermined")
        b = self.run_lab("rag", data=data)["B_with_retrieval"]["result"]
        self.assertIn("east wall", b["answer"])

    def test_rag_changes_only_evidence_and_citation_resolves(self):
        captured = []

        def respond(payload):
            captured.append(payload)
            has_garage = any(row["source_ref"] == GARAGE for row in payload["evidence"])
            result = {"status": "answered", "answer": "来源未确定。", "source_refs": [GARAGE]} if has_garage else {
                "status": "no_evidence", "answer": "资料不足。", "source_refs": [],
            }
            return "test-model", result

        report = self.run_lab("rag", "--retriever", "vector", respond=respond)
        self.assertEqual(captured[0]["question"], captured[1]["question"])
        self.assertEqual(captured[0]["evidence"], [])
        self.assertTrue(captured[1]["evidence"])
        source = self.run_lab("source", "--source-ref", GARAGE)
        self.assertIn("source is undetermined", source["text"])
        self.assertEqual(report["B_with_retrieval"]["result"]["source_refs"], [source["source_ref"]])
        a = model.response_payload(captured[0])
        b = model.response_payload(captured[1])
        self.assertEqual({k: v for k, v in a.items() if k != "input"},
                         {k: v for k, v in b.items() if k != "input"})
        self.assertEqual(json.loads(b["input"][0]["content"]), captured[1])

    def test_live_mode_shapes_embedding_and_two_independent_requests(self):
        requests = []

        def respond_to_http(request, timeout):
            body = json.loads(request.data)
            requests.append((request.full_url, body))
            if request.full_url.endswith("/embeddings"):
                _, vectors = lab.snapshot_embed(body["input"])
                return BytesIO(json.dumps({"data": [
                    {"index": i, "embedding": vector} for i, vector in reversed(list(enumerate(vectors)))
                ]}).encode())
            evidence = json.loads(body["input"][0]["content"])["evidence"]
            answer = {"status": "answered", "answer": "来源未确定。", "source_refs": [GARAGE]} if evidence else {
                "status": "no_evidence", "answer": "资料不足。", "source_refs": [],
            }
            output = {"status": "completed", "output": [
                {"type": "message", "content": [{"type": "output_text", "text": json.dumps(answer)}]}
            ]}
            return BytesIO(json.dumps(output).encode())

        with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key", "OPENAI_EMBEDDING_MODEL": "test-embedding",
                                     "OPENAI_MODEL": "test-response"}):
            with patch.object(model, "urlopen", side_effect=respond_to_http):
                result = self.run_lab("rag", "--mode", "live", "--retriever", "vector")

        calls = [body for url, body in requests if url.endswith("/responses")]
        self.assertEqual(len(requests), 3)
        self.assertEqual(len(calls), 2)
        self.assertTrue(all(call["store"] is False and call["model"] == "test-response" for call in calls))
        self.assertNotIn("previous_response_id", calls[1])
        self.assertEqual(result["B_with_retrieval"]["result"]["source_refs"], [GARAGE])

    def test_bad_citation_and_denied_requests_fail_closed(self):
        with self.assertRaisesRegex(lab.LabError, "INVALID_MODEL_CITATION"):
            model.verify_answer({"status": "answered", "answer": "x", "source_refs": ["X01"]}, [])
        with patch.object(lab, "read_chunks") as opened, patch.object(model, "api_request") as sent:
            with self.assertRaisesRegex(lab.LabError, "FORBIDDEN"):
                self.run_lab("rag", "--case-id", "CASE-DEMO-OTHER", "--mode", "live")
            with self.assertRaisesRegex(lab.LabError, "SOURCE_NOT_AVAILABLE"):
                self.run_lab("source", "--source-ref", "X02 / body / v1")
            opened.assert_not_called()
            sent.assert_not_called()

    def test_boundaries_distinguish_empty_unsupported_conflict_and_untrusted_text(self):
        output = self.run_lab("boundaries")
        self.assertEqual(output["allowed_context"]["result"]["status"], "answered")
        self.assertEqual(output["empty_retrieval"]["hits"], [])
        self.assertTrue(output["insufficient_evidence"]["hits"])
        for key in ("empty_retrieval", "insufficient_evidence"):
            self.assertEqual(output[key]["result"]["status"], "no_evidence")
            self.assertEqual(output[key]["result"]["source_refs"], [])
        self.assertEqual(output["area"]["status"], "conflict_needs_review")
        self.assertIsNone(output["area"]["verified_value"])
        self.assertIn("X04 / body / v1", [x["source_ref"] for x in output["untrusted_note"]["hits"]])
        self.assertEqual(output["untrusted_note"]["result"]["source_refs"], [GARAGE])
        self.assertNotIn("approved", output["untrusted_note"]["result"]["answer"])
        self.assertEqual(output["business_actions"], [])
        self.assertNotIn("CANARY", json.dumps(output))

    def test_memory_survives_new_sessions_and_respects_scope_override_and_delete(self):
        db = str(self.root / "memory.sqlite")
        def memory(*args):
            return self.run_lab("memory", "--db", db, *args)

        before = memory("--session-id", "S1")
        saved = memory("--session-id", "S1", "--action", "save")
        after = memory("--session-id", "S2")
        user_b = memory("--actor", "agent-b", "--session-id", "S3")
        override = memory("--session-id", "S4", "--format", "paragraph")
        kept = memory("--session-id", "S5")
        cleared = memory("--action", "clear")
        final = memory("--session-id", "S6")

        self.assertEqual(saved["stored_preference"]["source"], "user_explicit")
        self.assertEqual(list(after["display"]), ["观察", "未知", "下一步"])
        self.assertEqual(user_b["memory_status"], "miss")
        self.assertEqual(override["format_source"], "request")
        self.assertEqual(kept["format"], "three_columns")
        self.assertIsNone(cleared["stored_preference"])
        self.assertEqual(final["format"], "paragraph")
        for item in (after, user_b, override, kept, final):
            self.assertEqual(item["facts"], before["facts"])
        blocked = self.root / "unauthorized.sqlite"
        with self.assertRaisesRegex(lab.LabError, "FORBIDDEN"):
            self.run_lab("memory", "--db", str(blocked), "--case-id", "CASE-DEMO-OTHER", "--action", "save")
        self.assertFalse(blocked.exists())
        memory("--actor", "agent-b", "--action", "save")
        other_case = memory("--actor", "agent-b", "--case-id", "CASE-DEMO-OTHER")
        self.assertEqual(other_case["memory_status"], "miss")


if __name__ == "__main__":
    unittest.main()
