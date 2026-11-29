#!/usr/bin/env python3
import argparse
import json
import tempfile
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8000")
    args = parser.parse_args()
    try:
        with httpx.Client(base_url=args.url, timeout=25) as client:
            health = client.get("/api/health")
            health.raise_for_status()
            if not all(health.json()["keys"].get(key) for key in ("sarvam", "groq")):
                print("Skipped live smoke: configure both SARVAM_API_KEY and GROQ_API_KEY on the running server.")
                return 0
            tts = client.post("/api/tts", json={"text": "வணக்கம்", "language": "ta"})
            tts.raise_for_status()
            with tempfile.TemporaryDirectory() as directory:
                wav = Path(directory) / "greeting.wav"
                wav.write_bytes(tts.content)
                with wav.open("rb") as audio:
                    stt = client.post("/api/stt", files={"file": (wav.name, audio, "audio/wav")},
                                      data={"language": "ta"})
                    stt.raise_for_status()
            transcript = stt.json()["transcript"]
            fixtures = json.loads((ROOT / "backend/tests/fixtures/utterances.json").read_text(encoding="utf-8"))
            fixture = next(row for row in fixtures if row["id"] == "F01")
            result = client.post("/api/interpret", json={"transcript": fixture["transcript"], "language": "ta"})
            result.raise_for_status()
            result = result.json()
            drafts = result["drafts"]
            draft = drafts[0] if drafts else {}
            fields = {key: draft.get(key) for key in ("beneficiary_id", "gestation_or_age_months", "activity",
                                                       "next_visit_date", "next_visit_place")}
            print(json.dumps({"transcript": transcript, "engine": result["engine"], "llm": result["llm"],
                              "draft": fields}, ensure_ascii=False, indent=2))
            if not transcript.strip() or not result["llm"]["used"] or (
                fields["beneficiary_id"], fields["gestation_or_age_months"], fields["activity"]
            ) != (1, 7, "follow_up"):
                print("Live smoke did not exercise all providers successfully.")
                return 1
    except httpx.HTTPStatusError as error:
        print(f"Live smoke failed at {error.request.url.path} (HTTP {error.response.status_code}).")
        return 1
    except httpx.RequestError:
        print("Live smoke could not reach the running server.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
