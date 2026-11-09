"""Fetch popular, non-adult anime from AniList into data/catalogue.parquet.

    python fetch_catalogue.py [--limit 5000]

AniList allows about 30 requests a minute, so a 5,000-show catalogue (100 pages
of 50) takes about 4 minutes. Progress is appended to data/catalogue_raw.jsonl
one page at a time, so a run that is interrupted (or dropped offline) picks up
where it stopped when you start it again. Delete that file to start over.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import httpx
import pandas as pd

ENDPOINT = "https://graphql.anilist.co"
DATA_DIR = Path(__file__).parent / "data"
RAW = DATA_DIR / "catalogue_raw.jsonl"
OUT = DATA_DIR / "catalogue.parquet"
PER_PAGE = 50
DELAY_SECONDS = 2.3  # stays under 30 requests a minute

QUERY = """
query ($page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(type: ANIME, isAdult: false, sort: POPULARITY_DESC, format_in: [TV, TV_SHORT, MOVIE, OVA, ONA]) {
      id
      title { romaji english }
      format
      seasonYear
      startDate { year }
      episodes
      averageScore
      popularity
      genres
      description(asHtml: false)
      tags { name rank isMediaSpoiler isGeneralSpoiler }
      studios(isMain: true) { nodes { name } }
    }
  }
}
"""


def log(message: str) -> None:
    print(message, flush=True)


def post(client: httpx.Client, query: str, variables: dict) -> dict:
    """One AniList GraphQL call, retrying rate limits and dropped connections. Returns the data."""
    for attempt in range(6):
        try:
            res = client.post(ENDPOINT, json={"query": query, "variables": variables})
        except httpx.TransportError as err:
            wait = 10 * (attempt + 1)
            log(f"  network error ({type(err).__name__}); retrying in {wait}s")
            time.sleep(wait)
            continue
        if res.status_code == 429:
            wait = int(res.headers.get("retry-after", "60"))
            log(f"  rate limited; waiting {wait}s")
            time.sleep(wait)
            continue
        if res.status_code >= 500:
            time.sleep(10 * (attempt + 1))
            continue
        body = res.json()
        if res.status_code != 200 or body.get("errors"):
            raise RuntimeError(f"AniList error: {body.get("errors") or res.status_code}")
        return body["data"]
    raise RuntimeError("Gave up after repeated failures")


def fetch_page(client: httpx.Client, page: int) -> dict:
    return post(client, QUERY, {"page": page, "perPage": PER_PAGE})["Page"]


def completed_pages() -> tuple[int, bool]:
    """(last page already saved, whether AniList said it was the final page)."""
    if not RAW.exists():
        return 0, False
    last, done = 0, False
    for line in RAW.read_text(encoding="utf-8").splitlines():
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue  # a half-written last line from an interrupted run
        last, done = row["page"], not row["hasNextPage"]
    return last, done


def to_row(m: dict) -> dict:
    return {
        "id": m["id"],
        "title_romaji": (m["title"] or {}).get("romaji"),
        "title_english": (m["title"] or {}).get("english"),
        "format": m.get("format"),
        "year": m.get("seasonYear") or (m.get("startDate") or {}).get("year"),
        "episodes": m.get("episodes"),
        "score": m.get("averageScore"),
        "popularity": m.get("popularity"),
        "genres": m.get("genres") or [],
        "tags": [
            {"name": t["name"], "rank": t["rank"]}
            for t in (m.get("tags") or [])
            if not t.get("isMediaSpoiler") and not t.get("isGeneralSpoiler")
        ],
        "studios": [s["name"] for s in ((m.get("studios") or {}).get("nodes") or [])],
        "description": m.get("description") or "",
    }


def build_parquet(limit: int) -> int:
    rows: dict[int, dict] = {}
    for line in RAW.read_text(encoding="utf-8").splitlines():
        try:
            page = json.loads(line)
        except json.JSONDecodeError:
            continue
        for m in page["media"]:
            rows.setdefault(m["id"], to_row(m))  # popularity shifts between runs: keep the first copy
    df = pd.DataFrame(rows.values()).head(limit)
    df.to_parquet(OUT, index=False)
    return len(df)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--limit", type=int, default=5000, help="how many shows to keep (default 5000)")
    args = parser.parse_args()

    DATA_DIR.mkdir(exist_ok=True)
    pages_needed = -(-args.limit // PER_PAGE)
    last, done = completed_pages()
    if last:
        log(f"Resuming after page {last} of {pages_needed}")

    with httpx.Client(timeout=30, headers={"Accept": "application/json"}) as client:
        for page in range(last + 1, pages_needed + 1):
            if done:
                break
            data = fetch_page(client, page)
            with RAW.open("a", encoding="utf-8") as f:
                f.write(json.dumps({"page": page, "hasNextPage": data["pageInfo"]["hasNextPage"], "media": data["media"]}) + "\n")
            done = not data["pageInfo"]["hasNextPage"]
            if page % 10 == 0 or page == pages_needed:
                log(f"  page {page}/{pages_needed}")
            time.sleep(DELAY_SECONDS)

    count = build_parquet(args.limit)
    log(f"Wrote {count} shows to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
