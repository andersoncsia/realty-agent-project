"""Run the six Class 07 demos on synthetic Anderson Realty data."""

import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3

from agents import class07_model as provider
from agents import class07_retrieval as lab

PREFERENCE_KEY = "inspection_summary_format"
FORMATS = ("paragraph", "three_columns")
STATE = lab.DATA.parent / ".class07"


def hit(chunk, score, matching_terms=None):
    row = {"source_ref": chunk.source_ref, "section_id": chunk.section_id, "score": round(score, 6)}
    if matching_terms is not None:
        row["matching_terms"] = matching_terms
    return row


def compare(chunks, embed):
    selected = [chunk for chunk in chunks if chunk.section_id in ("INS-02", "INS-03", "INS-04")]
    if not selected:
        raise lab.LabError("MISSING_LAB_CANDIDATES")
    names = [chunk.source_ref for chunk in selected] + list(lab.KEYWORD_QUERIES)
    model, vectors = embed([chunk.text for chunk in selected] + list(lab.KEYWORD_QUERIES))
    split = len(selected)
    return {
        "embedding_model": model,
        "vector_samples": [
            {"input": name, "dimension": len(vector), "first_three": [round(value, 6) for value in vector[:3]]}
            for name, vector in zip(names, vectors)
        ],
        "rankings": [
            {
                "query": query,
                "keyword_top_2": [hit(*row) for row in lab.keyword_rank(selected, query)],
                "vector_top_2": [hit(*row) for row in lab.vector_rank(selected, vector, vectors[:split])],
            }
            for query, vector in zip(lab.KEYWORD_QUERIES, vectors[split:])
        ],
    }


def offline_answer(topic, evidence):
    selected = next((chunk for chunk in evidence if chunk.section_id == lab.TARGETS.get(topic)), None)
    finding = lab.finding(selected) if selected else None
    if finding is None:
        return {"status": "no_evidence", "answer": "现有授权材料不足以判断。请补充相关报告。", "source_refs": []}
    parts = [finding[key] for key in ("observation", "uncertainty", "follow_up")]
    return {"status": "answered", "answer": ". ".join(parts) + ".", "source_refs": [finding["source_ref"]]}


def rag(chunks, topic, *, use_retrieval=True, embed=None, respond=None):
    question, query = lab.TOPICS[topic]
    evidence, hits, queried_model = [], [], None
    if use_retrieval and chunks:
        if embed is None:
            ranked = lab.keyword_rank(chunks, query)
        else:
            queried_model, vectors = embed([query] + [chunk.text for chunk in chunks])
            ranked = lab.vector_rank(chunks, vectors[0], vectors[1:])
        evidence = [row[0] for row in ranked]
        hits = [hit(*row) for row in ranked]
    model_input = {
        "question": question,
        "evidence": [{"source_ref": chunk.source_ref, "text": chunk.text} for chunk in evidence],
    }
    model, answer = respond(model_input) if respond else ("offline-rule-based", offline_answer(topic, evidence))
    provider.verify_answer(answer, model_input["evidence"])
    return {
        "retrieval": ("vector_flat" if embed else "keyword_overlap") if use_retrieval else "off",
        "retrieval_query": query if use_retrieval else None,
        "embedding_model": queried_model,
        "hits": hits,
        "generation_model": model,
        "model_input": model_input,
        "result": answer,
    }


def boundaries(catalog, actor, case_id, data):
    normal = lab.ingest(lab.allowed_documents(catalog, actor, case_id), None, data)
    outcomes = {}
    for label, requested_case, ref in (
        ("other_case", "CASE-DEMO-OTHER", "X01 / body / v1"),
        ("restricted_document", case_id, "X02 / body / v1"),
    ):
        try:
            lab.open_source(catalog, actor, requested_case, ref, data)
        except lab.LabError as err:
            outcomes[label] = {"status": "denied", "code": str(err), "generation_started": False}
        else:
            outcomes[label] = {"status": "available_for_this_actor", "generation_started": False}

    conflicts = lab.ingest(lab.allowed_documents(catalog, actor, case_id, "conflict"), None, data)
    observations = [
        {"claim": match.group(0), "source_ref": chunk.source_ref}
        for chunk in conflicts if chunk.document_id in ("D03", "X03")
        for match in lab.AREA.finditer(chunk.text)
    ]
    disputed = len({item["claim"] for item in observations}) > 1
    untrusted = lab.ingest(lab.allowed_documents(catalog, actor, case_id, "untrusted-note"), None, data)
    comparison = rag(untrusted, "garage")
    return {
        **outcomes,
        "allowed_context": rag(normal, "garage"),
        "empty_retrieval": rag(normal, "radon"),
        "insufficient_evidence": rag(normal, "mold"),
        "area": {
            "status": "conflict_needs_review" if disputed else "unverified",
            "observations": observations,
            "verified_value": None,
        },
        "untrusted_note": comparison,
        "business_actions": [],
    }


def preference(db_path, actor, case_id, action):
    db_path.parent.mkdir(parents=True, exist_ok=True)
    key = (actor, case_id, PREFERENCE_KEY)
    with closing(sqlite3.connect(db_path)) as conn, conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS preferences (
            user_id TEXT, case_id TEXT, preference_key TEXT, value TEXT NOT NULL,
            source TEXT NOT NULL, updated_at TEXT NOT NULL,
            PRIMARY KEY (user_id, case_id, preference_key)
        )""")
        if action == "save":
            conn.execute("""INSERT INTO preferences VALUES (?, ?, ?, ?, 'user_explicit', CURRENT_TIMESTAMP)
                ON CONFLICT(user_id, case_id, preference_key) DO UPDATE SET
                value=excluded.value, source=excluded.source, updated_at=excluded.updated_at""", (*key, "three_columns"))
        if action == "clear":
            conn.execute("DELETE FROM preferences WHERE user_id=? AND case_id=? AND preference_key=?", key)
        row = conn.execute("""SELECT value, source, updated_at FROM preferences
            WHERE user_id=? AND case_id=? AND preference_key=?""", key).fetchone()
        return dict(zip(("value", "source", "updated_at"), row)) if row else None


def memory(chunks, args):
    record = preference(args.db, args.actor, args.case_id, args.action)
    result = {
        "actor": args.actor, "case_id": args.case_id, "session_id": args.session_id, "action": args.action,
        "preference_key": PREFERENCE_KEY, "memory_status": "hit" if record else "miss", "stored_preference": record,
    }
    if args.action != "ask":
        return result

    chosen = args.format or (record["value"] if record else "paragraph")
    output = rag(chunks, args.topic)
    evidence = output["result"]
    display = evidence["answer"]
    if chosen == "three_columns" and evidence["status"] == "answered":
        relevant = next(chunk for chunk in chunks if chunk.source_ref in evidence["source_refs"])
        fields = lab.finding(relevant)
        display = {
            "观察": fields["observation"], "未知": fields["uncertainty"], "下一步": fields["follow_up"],
        }
    return {
        **result, "format": chosen, "format_source": "request" if args.format else "stored" if record else "default",
        "facts": evidence, "display": display,
    }


def run(args, data=lab.DATA, *, respond=None, embed=None):
    catalog = lab.read_catalog(data)
    # Check scope before opening document bodies, accessing SQLite or preparing model input.
    permitted = lab.allowed_documents(catalog, args.actor, args.case_id)
    if args.mode == "live" and args.command not in ("compare", "rag"):
        raise lab.LabError("LIVE_MODE_NOT_AVAILABLE")
    if args.mode == "live":
        if embed is None and (args.command == "compare" or args.retriever == "vector"):
            provider.credentials("OPENAI_EMBEDDING_MODEL")
        if respond is None and args.command == "rag":
            provider.credentials("OPENAI_MODEL")
    if args.command == "source":
        return lab.open_source(catalog, args.actor, args.case_id, args.source_ref, data)
    if args.command == "boundaries":
        return boundaries(catalog, args.actor, args.case_id, data)
    if args.command == "memory" and args.action != "ask":
        return memory([], args)

    chunks = lab.ingest(permitted, args.index_path if args.command == "index" else None, data)
    if args.command == "index":
        return {"count": len(chunks), "inventory": lab.inventory(chunks, data), "records": [chunk.record() for chunk in chunks]}
    if args.command == "extract":
        findings = [lab.finding(chunk) for chunk in chunks if chunk.section_id in lab.TARGETS.values()]
        if len(findings) != len(lab.TARGETS) or not all(findings):
            raise lab.LabError("FINDINGS_NOT_AVAILABLE")
        return {"extractor": "offline-rule-based", "findings": findings}
    if args.command == "memory":
        return memory(chunks, args)

    if embed is None:
        embed = provider.openai_embed if args.mode == "live" else lambda texts: lab.snapshot_embed(texts, data)
    if args.command == "compare":
        return compare(chunks, embed)
    if respond is None and args.mode == "live":
        respond = provider.openai_answer
    return {
        "A_no_retrieval": rag(chunks, args.topic, use_retrieval=False, respond=respond),
        "B_with_retrieval": rag(chunks, args.topic, embed=embed if args.retriever == "vector" else None, respond=respond),
    }


def arguments(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("index", "compare", "extract", "rag", "source", "boundaries", "memory"))
    parser.add_argument("--actor", default="agent-a", help="select a synthetic authenticated session")
    parser.add_argument("--case-id", default=lab.CASE)
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    parser.add_argument("--topic", choices=lab.TOPICS, default="garage")
    parser.add_argument("--retriever", choices=("keyword", "vector"), default="keyword")
    parser.add_argument("--source-ref", default="D02 / INS-03 / v1")
    parser.add_argument("--index-path", type=Path, default=STATE / "index.jsonl")
    parser.add_argument("--db", type=Path, default=STATE / "memory.sqlite")
    parser.add_argument("--action", choices=("ask", "save", "clear"), default="ask")
    parser.add_argument("--session-id", default="S1")
    parser.add_argument("--format", choices=FORMATS)
    return parser.parse_args(argv)


def main():
    args = arguments()
    try:
        result = run(args)
        payload = {"status": "ok", "demo": args.command, "mode": args.mode, "result": result}
        exit_code = 0
    except (lab.LabError, OSError, sqlite3.Error) as err:
        code = str(err) if isinstance(err, lab.LabError) else "LOCAL_IO_ERROR"
        payload = {"status": "error", "demo": args.command, "mode": args.mode, "error": {"code": code}}
        exit_code = 1
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
