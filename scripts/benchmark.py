#!/usr/bin/env python3
import argparse
import json
import mimetypes
import os
from collections import defaultdict
from pathlib import Path
from time import perf_counter

import httpx

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ("beneficiary_id", "gestation_or_age_months", "activity", "next_visit_date", "next_visit_place")
CONDITIONS = ("quiet", "fan", "traffic")


def cell(value):
    return str(value).replace("|", "\\|").replace("\r", " ").replace("\n", " ")


def instructions():
    print("Skipped benchmark: copy bench/manifest.example.json to bench/manifest.json, add audio clips, "
          "and configure SARVAM_API_KEY on the running server.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8000")
    parser.add_argument("--manifest", type=Path, default=ROOT / "bench/manifest.json")
    args = parser.parse_args()
    if not args.manifest.is_file():
        instructions()
        return 0
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    if not manifest or not any((args.manifest.parent / row["file"]).is_file() for row in manifest):
        instructions()
        return 0
    lines = ["# Voice benchmark", "", "| Clip | Condition | Transcript | Field matches | Latency ms |",
             "| --- | --- | --- | --- | --- |"]
    totals = defaultdict(lambda: [0, 0, 0, 0])
    try:
        with httpx.Client(base_url=args.url, timeout=25) as client:
            health = client.get("/api/health")
            health.raise_for_status()
            if not health.json()["keys"]["sarvam"]:
                instructions()
                return 0
            for row in manifest:
                path = args.manifest.parent / row["file"]
                condition = row["condition"]
                if condition not in CONDITIONS or not all(field in row["expect"] for field in FIELDS):
                    raise ValueError("unknown condition or missing expected fields")
                if not path.is_file():
                    lines.append(f"| {cell(row['file'])} | {condition} | — | Missing clip | — |")
                    continue
                started = perf_counter()
                transcript = ""
                matched = 0
                stats = totals[condition]
                stats[0] += 1
                stats[2] += len(FIELDS)
                try:
                    with path.open("rb") as audio:
                        mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
                        stt = client.post("/api/stt", files={"file": (path.name, audio, mime)},
                                          data={"language": row["language"]})
                    stt.raise_for_status()
                    transcript = stt.json()["transcript"]
                    payload = {"transcript": transcript, "language": row["language"]}
                    if os.getenv("ALLOW_TIME_OVERRIDE", "").lower() == "true":
                        payload["today"] = "2026-12-02"
                    response = client.post("/api/interpret", json=payload)
                    response.raise_for_status()
                    drafts = response.json()["drafts"]
                    draft = drafts[0] if drafts else {}
                    scores = {field: bool(draft) and draft.get(field) == row["expect"][field] for field in FIELDS}
                    matched = sum(scores.values())
                    result = ", ".join(f"{field}={'match' if score else 'miss'}" for field, score in scores.items())
                except httpx.HTTPStatusError as error:
                    result = f"{error.request.url.path} HTTP {error.response.status_code}"
                    stats[3] += 1
                except httpx.RequestError:
                    result = "Network request failed"
                    stats[3] += 1
                latency = round((perf_counter() - started) * 1000)
                stats[1] += matched
                lines.append("| " + " | ".join(map(cell, [row["file"], condition, transcript, result, latency])) + " |")
    except httpx.HTTPError:
        print("Benchmark could not read the running server's health endpoint.")
        return 1
    lines.extend(["", "| Condition | Clips | Matched fields | Total fields | Failed requests |",
                  "| --- | --- | --- | --- | --- |"])
    for condition in CONDITIONS:
        lines.append("| " + " | ".join(map(str, [condition, *totals[condition]])) + " |")
    report = ROOT / "docs/BENCHMARK.md"
    report.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {report.relative_to(ROOT)}")
    return int(any(stats[3] for stats in totals.values()))


if __name__ == "__main__":
    raise SystemExit(main())
