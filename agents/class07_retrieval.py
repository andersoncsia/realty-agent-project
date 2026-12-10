"""Class 07 evidence storage and retrieval for the Anderson Realty lab."""

import csv
from dataclasses import asdict, dataclass
from hashlib import sha256
import json
import math
from os import replace
from pathlib import Path
import re
from collections import defaultdict
from tempfile import NamedTemporaryFile

DATA = Path(__file__).resolve().parents[1] / "data"
CASE = "CASE-DEMO-001"
KEYWORD_QUERIES = ("garage moisture", "damp patch inside the car bay")
TOPICS = {
    "garage": ("车库潮渍的原因是什么？报告建议怎么做？", KEYWORD_QUERIES[0]),
    "roof": ("报告是否确定屋顶剩余寿命？接下来建议做什么？", "roof flashing"),
    "mold": ("是否有霉菌化验结果？", KEYWORD_QUERIES[0]),
    "radon": ("是否有氡气检测报告？", "radon laboratory assay"),
}
TARGETS = {"garage": "INS-03", "roof": "INS-02"}
SECTION = re.compile(r"^\[(INS-[0-9]+)\] (.*?)(?=^\[INS-[0-9]+\] |\Z)", re.M | re.S)
WORD = re.compile(r"[a-z]+")
AREA = re.compile(r"\b\d[\d,]* sq ft\b")


class LabError(Exception):
    """A failure code that the classroom CLI can safely report."""


@dataclass(frozen=True)
class Chunk:
    case_id: str
    document_id: str
    section_id: str
    version: str
    path: str
    text: str

    @property
    def source_ref(self):
        return f"{self.document_id} / {self.section_id} / {self.version}"

    def record(self):
        return {**asdict(self), "source_ref": self.source_ref}


def read_catalog(data=DATA):
    return json.loads((data / "class07" / "catalog.json").read_text(encoding="utf-8"))


def authorize(catalog, actor, case_id):
    if actor not in catalog["cases"].get(case_id, []):
        raise LabError("FORBIDDEN")


def allowed_documents(catalog, actor, case_id, scenario="normal"):
    authorize(catalog, actor, case_id)
    return [
        document for document in catalog["documents"]
        if document["case_id"] == case_id
        and document.get("scenario", "normal") in ("normal", scenario)
        and actor in document.get("readers", [actor])
    ]


def read_chunks(document, data):
    path = document["file"]
    text = (data / path).read_text(encoding="utf-8").strip()
    sections = SECTION.findall(text) if document["format"] == "sections" else [("body", text)]
    if not sections or any(not body.strip() for _, body in sections):
        raise LabError("INVALID_DOCUMENT")
    return [
        Chunk(document["case_id"], document["id"], section_id, document["version"], f"data/{path}", body.strip())
        for section_id, body in sections
    ]


def ingest(documents, index_path, data=DATA):
    # Rebuild this authorized snapshot to make repeat runs idempotent.
    rows = {}
    for document in documents:
        for chunk in read_chunks(document, data):
            key = (chunk.case_id, chunk.document_id, chunk.version, chunk.section_id)
            if key in rows:
                raise LabError("DUPLICATE_SOURCE")
            rows[key] = chunk
    chunks = list(rows.values())
    if index_path:
        index_path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=index_path.parent, delete=False) as stream:
            temporary_path = Path(stream.name)
            try:
                for chunk in chunks:
                    stream.write(json.dumps(chunk.record(), ensure_ascii=False) + "\n")
                stream.close()
                replace(temporary_path, index_path)
            finally:
                temporary_path.unlink(missing_ok=True)
    return chunks


def open_source(catalog, actor, case_id, source_ref, data=DATA, scenario="normal"):
    for document in allowed_documents(catalog, actor, case_id, scenario):
        if source_ref.startswith(f"{document['id']} / ") and source_ref.endswith(f" / {document['version']}"):
            for chunk in read_chunks(document, data):
                if chunk.source_ref == source_ref:
                    return chunk.record()
    raise LabError("SOURCE_NOT_AVAILABLE")


def inventory(chunks, data=DATA):
    with (data / "docs_index.csv").open(encoding="utf-8", newline="") as stream:
        statuses = {row["document_id"]: row["status"] for row in csv.DictReader(stream)}
    output = [{"document_id": doc_id, "status": statuses[doc_id]} for doc_id in ("D02", "D03")
              if any(chunk.document_id == doc_id for chunk in chunks)]
    floor_plan = next((chunk for chunk in chunks if chunk.document_id == "D03"), None)
    if floor_plan is not None:
        match = AREA.search(floor_plan.text)
        if not match or "has yet to verify" not in floor_plan.text:
            raise LabError("INVALID_FLOOR_PLAN")
        output[-1]["area"] = {"value": match.group(0), "verification": "unverified", "source_ref": floor_plan.source_ref}
    return output


def terms(text):
    return set(WORD.findall(text.lower()))


def keyword_rank(chunks, query, k=2):
    postings = defaultdict(list)
    for chunk in chunks:
        for term in terms(chunk.text):
            postings[term].append(chunk)
    matched = defaultdict(set)
    for term in terms(query):
        for chunk in postings[term]:
            matched[chunk].add(term)
    order = sorted(matched, key=lambda chunk: (-len(matched[chunk]), chunk.source_ref))
    return [(chunk, len(matched[chunk]), sorted(matched[chunk])) for chunk in order[:k]]


def cosine(left, right):
    if not left or len(left) != len(right):
        raise LabError("INVALID_EMBEDDING_DIMENSION")
    left_length = math.sqrt(sum(value * value for value in left))
    right_length = math.sqrt(sum(value * value for value in right))
    if not left_length or not right_length:
        raise LabError("INVALID_EMBEDDING")
    return sum(a * b for a, b in zip(left, right)) / (left_length * right_length)


def vector_rank(chunks, query_vector, vectors, k=2):
    if len(chunks) != len(vectors):
        raise LabError("INVALID_EMBEDDING_COUNT")
    scored = [(chunk, cosine(query_vector, vector)) for chunk, vector in zip(chunks, vectors)]
    return sorted(scored, key=lambda item: (-item[1], item[0].source_ref))[:k]


def text_digest(text):
    return sha256(text.encode("utf-8")).hexdigest()


def snapshot_embed(texts, data=DATA):
    snapshot = json.loads((data / "class07" / "sentence_vectors.json").read_text(encoding="utf-8"))
    try:
        vectors = [snapshot["vectors_by_sha256"][text_digest(text)] for text in texts]
    except KeyError as err:
        raise LabError("EMBEDDING_SNAPSHOT_MISS") from err
    return snapshot["model"], vectors


def finding(chunk):
    """Offline extractor for the two known report section shapes."""
    if chunk.section_id == "INS-03":
        observation, separator, remainder = chunk.text.partition("; ")
        uncertainty, boundary, follow_up = remainder.partition(". Recommend ")
    elif chunk.section_id == "INS-02":
        observation, separator, remainder = chunk.text.partition(". Recommend ")
        follow_up, boundary, uncertainty = remainder.partition("; ")
    else:
        return None
    if not separator or not boundary or ": " not in observation or not uncertainty or not follow_up:
        return None
    return {
        "observation": observation.split(": ", 1)[1].rstrip("."),
        "uncertainty": uncertainty.rstrip("."),
        "follow_up": follow_up.rstrip("."),
        "source_ref": chunk.source_ref,
    }
