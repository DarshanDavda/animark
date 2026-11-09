"""Fetch AniList relations (sequels, prequels, side stories...) for every show in the catalogue.

    python fetch_relations.py

Writes data/relations.parquet (source, target, type, target_format). The model uses it to
group shows into franchises and to find the next sequel to watch. Like fetch_catalogue.py it
respects AniList's rate limit (about 30 requests a minute) and is resumable: progress is
appended to data/relations_raw.jsonl one batch of 50 shows at a time. Delete that file to start over.
"""

from __future__ import annotations

import json
import sys
import time

import httpx
import pandas as pd

from fetch_catalogue import DATA_DIR, DELAY_SECONDS, log, post
from fetch_catalogue import OUT as CATALOGUE

RAW = DATA_DIR / "relations_raw.jsonl"
OUT = DATA_DIR / "relations.parquet"
BATCH = 50

QUERY = """
query ($ids: [Int]) {
  Page(perPage: 50) {
    media(id_in: $ids, type: ANIME) {
      id
      relations {
        edges {
          relationType(version: 2)
          node { id type format }
        }
      }
    }
  }
}
"""


def done_batches() -> dict[int, list[int]]:
    """{batch index: the ids it covered} for batches already saved."""
    done: dict[int, list[int]] = {}
    if RAW.exists():
        for line in RAW.read_text(encoding="utf-8").splitlines():
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue  # half-written last line from an interrupted run
            done[row["batch"]] = row["ids"]
    return done


def build_parquet() -> int:
    edges = []
    for line in RAW.read_text(encoding="utf-8").splitlines():
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        for m in row["media"]:
            for e in (m.get("relations") or {}).get("edges") or []:
                node = e["node"]
                if node["type"] != "ANIME":
                    continue  # manga adaptations and the like
                edges.append(
                    {"source": m["id"], "target": node["id"], "type": e["relationType"], "target_format": node.get("format")}
                )
    df = pd.DataFrame(edges, columns=["source", "target", "type", "target_format"]).drop_duplicates()
    df.to_parquet(OUT, index=False)
    return len(df)


def main() -> int:
    if not CATALOGUE.exists():
        raise SystemExit(f"{CATALOGUE} not found. Run fetch_catalogue.py first.")
    ids = pd.read_parquet(CATALOGUE, columns=["id"])["id"].tolist()
    batches = [ids[i : i + BATCH] for i in range(0, len(ids), BATCH)]
    done = done_batches()
    todo = [i for i, b in enumerate(batches) if done.get(i) != b]
    if len(todo) < len(batches):
        log(f"Resuming: {len(batches) - len(todo)} of {len(batches)} batches already saved")

    with httpx.Client(timeout=30, headers={"Accept": "application/json"}) as client:
        for n, i in enumerate(todo, 1):
            data = post(client, QUERY, {"ids": batches[i]})["Page"]
            with RAW.open("a", encoding="utf-8") as f:
                f.write(json.dumps({"batch": i, "ids": batches[i], "media": data["media"]}) + "\n")
            if n % 10 == 0 or n == len(todo):
                log(f"  {n}/{len(todo)} batches")
            time.sleep(DELAY_SECONDS)

    count = build_parquet()
    log(f"Wrote {count} relations to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
