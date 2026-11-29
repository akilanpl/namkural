#!/usr/bin/env python3
"""Exercise the shipped keyless HTTP application using the tracked F01 fixture."""
import argparse
import json
import sys
import uuid
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin
from urllib.request import Request, urlopen


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.assets = {"javascript": [], "css": []}

    def handle_starttag(self, tag, attrs):
        params = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "script" and params.get("src"):
            self.assets["javascript"].append(params["src"])
        if tag == "link" and params.get("rel") == "stylesheet" and params.get("href"):
            self.assets["css"].append(params["href"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def check(condition, label):
    if not condition:
        raise SystemExit("FAIL: " + label)


class App:
    def __init__(self, base):
        self.base = base.rstrip("/") + "/"

    def request(self, path, payload=None, expected=200):
        url = urljoin(self.base, path)
        # Only fetch from the test app. External resources are outside this smoke test.
        check(url.startswith(self.base), "asset URL is outside the application")
        data = None if payload is None else json.dumps(payload).encode()
        request = Request(url, data=data, headers={"Content-Type": "application/json"} if data is not None else {})
        try:
            response = urlopen(request, timeout=10)
        except HTTPError as error:
            response = error
        with response:
            check(response.status == expected, f"{path}: expected HTTP {expected}, got {response.status}")
            return response.read(), response.headers.get_content_type()

    def json(self, path, payload=None, expected=200):
        return json.loads(self.request(path, payload, expected)[0])


def keyless_page(app):
    health = app.json("/api/health")
    check(health["status"] == health["db"] == "ok", "API and database ready")
    check(health["keys"] == {"sarvam": False, "groq": False}, "provider keys absent")
    check(health["providers"] == {"stt": "browser", "llm": "rules", "tts": "browser"}, "built-in providers active")
    check(health["limits"]["used_today"] == 0, "no cloud requests")
    body, content_type = app.request("/")
    page = Page()
    page.feed(body.decode())
    check(content_type == "text/html" and page.title == "NamKural – நம் குரல்", "NamKural root HTML and title")
    for kind, paths in page.assets.items():
        check(bool(paths), f"HTML references {kind}")
        for path in paths:
            body, content_type = app.request(path)
            matches = content_type in {"application/javascript", "text/javascript"} if kind == "javascript" else content_type == "text/css"
            check(bool(body) and matches, f"{kind} asset content at {path}")
    print("PASS: keyless health, NamKural HTML, JavaScript and CSS", file=sys.stderr)


def confirmed_visit(app, fixture):
    no_key = app.json("/api/stt", {}, 503)
    check(no_key == {"error": {"code": "key_not_set"}}, "STT keyless response")
    turn = {"language": fixture["language"], "transcript": fixture["transcript"]}
    result = app.json("/api/interpret", turn)
    check(result["engine"] == "rules" and result["llm"]["fallback_reason"] == "no_key", "F01 uses built-in rules")
    check(result["intent"] == "record_visit" and len(result["drafts"]) == fixture["expect"]["drafts"], "F01 intent and draft count")
    draft = result["drafts"][0]
    for field, value in fixture["expect"]["d0"].items():
        check(draft.get(field) == value, f"F01 {field} matches the fixture")
    answer = app.json("/api/interpret", {**turn, "transcript": "வர செவ்வாய்.", "context": {
        "draft": draft, "asking_field": "next_visit_date",
    }})
    today = date.fromisoformat(result["today"])
    next_tuesday = today + timedelta(days=(1 - today.weekday()) % 7 or 7)
    check(answer["intent"] == "answer" and answer["answered"] and len(answer["drafts"]) == 1,
          "Tamil date clarification answered")
    final = answer["drafts"][0]
    check(not final["missing"] and final["next_visit_date"] == next_tuesday.isoformat(), "next Tuesday resolved")
    fields = ("beneficiary_id", "visit_date", "category", "activity", "services_given", "danger_signs",
              "gestation_or_age_months", "next_visit_date", "next_visit_place")
    payload = {key: final[key] for key in fields}
    payload.update(idempotency_key="release-smoke-" + uuid.uuid4().hex,
                   language=fixture["language"], transcript=final["source_text"])
    rejected = app.json("/api/visits", payload, 409)
    check(rejected == {"error": {"code": "confirmation_required"}}, "new save rejects a missing token")
    approval = app.json("/api/interpret", {**turn, "transcript": "ஆமாம்", "context": {
        "draft": final, "asking_field": "confirm", "final_visit": payload,
    }})
    token = approval.get("confirmation_token")
    check(approval["intent"] == "confirm_yes" and bool(token), "Tamil confirmation issues a token")
    saved = app.json("/api/visits", {**payload, "confirmation_token": token}, 201)
    replay = app.json("/api/visits", payload)
    check(saved["duplicate"] is False and replay == {**saved, "duplicate": True}, "save and idempotent replay")
    followup = saved["followup"]
    check(followup is not None and followup["due_date"] == next_tuesday.isoformat(), "saved follow-up date")
    check(followup["visit_id"] == saved["visit"]["id"], "follow-up links to the saved visit")
    print("PASS: F01, no-key STT, Tamil clarification, protected save and replay", file=sys.stderr)
    return saved["visit"]["id"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--fixture", default="backend/tests/fixtures/utterances.json",
                        help="Path to the fixture file, or - to read it from stdin")
    parser.add_argument("--persisted-id", type=int, help="Verify a previous smoke visit after a restart")
    options = parser.parse_args()
    app = App(options.url)
    keyless_page(app)
    if options.persisted_id is not None:
        rows = app.json("/api/followups?status=all")
        check(sum(row["visit_id"] == options.persisted_id for row in rows) == 1,
              "the original visit's follow-up survived restart")
        print(f"PASS: visit {options.persisted_id} follow-up persisted")
    else:
        fixtures = json.load(sys.stdin) if options.fixture == "-" else json.loads(Path(options.fixture).read_text(encoding="utf-8"))
        fixture = next(row for row in fixtures if row["id"] == "F01")
        print(confirmed_visit(app, fixture))


if __name__ == "__main__":
    main()
