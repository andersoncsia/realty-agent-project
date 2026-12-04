"""Class 06 student starter. Complete the checklist runtime in this file."""
import argparse
import json
from pathlib import Path

CASE_ID = "CASE-DEMO-001"
STATUS_NAMES = ("received", "missing", "unknown", "needs_confirmation")
SCENARIOS = ("normal", "source-timeout", "invalid-json", "unknown-tool", "step-limit")
DATA = Path(__file__).resolve().parents[1] / "data" / "docs_index.csv"


def run_checklist(actor, case_id, scenario="normal", source=DATA):
    """Implement the scenario contract in docs/class06_lab.md."""
    return {
        "status": "error",
        "error": {"code": "NOT_IMPLEMENTED"},
        "trace": [{"event": "request_failed", "code": "NOT_IMPLEMENTED"}],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--actor", default="coordinator", help="fake session actor")
    parser.add_argument("--case-id", default=CASE_ID)
    parser.add_argument("--scenario", choices=SCENARIOS, default="normal")
    args = parser.parse_args()
    response = run_checklist(args.actor, args.case_id, args.scenario)
    print(json.dumps(response, ensure_ascii=False, indent=2))
    return 0 if response["status"] == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())
