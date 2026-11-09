"""Offline evaluation on synthetic user profiles. Writes EVALUATION.md.

    python evaluate.py [--users 1000] [--seed 7] [--clusters 12]

How it works
  1. Cluster the catalogue by genre (k-means on genre one-hot vectors). A cluster is
     a "taste", e.g. dark fantasy/action or romance/slice of life.
  2. A synthetic user picks one cluster and gets a watchlist: 10 completed shows and
     2 watching from that cluster (sampled by popularity, because people watch
     popular shows), 3 plan-to-watch from anywhere and 2 dropped from other clusters.
  3. One more completed show from the same cluster is held out. The recommender sees
     the watchlist without it; it is a hit if the held-out show is in the top 10.

The numbers measure whether the model recovers a held-out show from the same taste.
They do not measure real-user satisfaction (see the caveats written into EVALUATION.md).
"""

from __future__ import annotations

import argparse
import math
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans

from rec.config import CATALOGUE_PATH, DEFAULT_WEIGHTS
from rec.model import Model, WatchEntry

REPORT = Path(__file__).parent / "EVALUATION.md"
CUTOFFS = (10, 20, 50)

CONFIGS = {
    "Genres only": {"genres": 1, "tags": 0, "studios": 0, "description": 0},
    "Description only": {"genres": 0, "tags": 0, "studios": 0, "description": 1},
    "Genres + tags": {"genres": 0.5, "tags": 0.5, "studios": 0, "description": 0},
    "Genres + tags + studios": {"genres": 0.4, "tags": 0.4, "studios": 0.2, "description": 0},
    "Full model (default weights)": DEFAULT_WEIGHTS,
}


def genre_clusters(df: pd.DataFrame, k: int, seed: int) -> np.ndarray:
    genres = sorted({g for gs in df["genres"] for g in gs})
    col = {g: i for i, g in enumerate(genres)}
    M = np.zeros((len(df), len(genres)), dtype=np.float32)
    for r, gs in enumerate(df["genres"]):
        for g in gs:
            M[r, col[g]] = 1.0
    return KMeans(n_clusters=k, n_init=10, random_state=seed).fit_predict(M)


def sample(rng, rows: np.ndarray, weights: np.ndarray, n: int) -> list[int]:
    p = weights[rows] / weights[rows].sum()
    return list(rng.choice(rows, size=min(n, len(rows)), replace=False, p=p))


def make_users(df: pd.DataFrame, labels: np.ndarray, n_users: int, rng) -> list[dict]:
    pop = np.sqrt(df["popularity"].fillna(1).to_numpy(dtype=float) + 1)
    sizes = np.bincount(labels)
    usable = [c for c, s in enumerate(sizes) if s >= 40]
    ids = df["id"].to_numpy()
    episodes = df["episodes"].to_numpy()
    users = []
    for _ in range(n_users):
        c = int(rng.choice(usable))
        in_c = np.flatnonzero(labels == c)
        out_c = np.flatnonzero(labels != c)
        taste = sample(rng, in_c, pop, 13)  # 10 completed, 2 watching, 1 held out
        completed, watching, held_out = taste[:10], taste[10:12], taste[12]
        taken = set(taste)
        plan = [r for r in sample(rng, np.arange(len(df)), pop, 6) if r not in taken][:3]
        taken |= set(plan)
        dropped = [r for r in sample(rng, out_c, pop, 4) if r not in taken][:2]
        entries = [WatchEntry(int(ids[r]), "completed", int(episodes[r]) if not pd.isna(episodes[r]) else 12) for r in completed]
        for r in watching:
            total = int(episodes[r]) if not pd.isna(episodes[r]) else 12
            entries.append(WatchEntry(int(ids[r]), "watching", int(rng.integers(1, max(2, total)))))
        entries += [WatchEntry(int(ids[r]), "plan_to_watch", 0) for r in plan]
        entries += [WatchEntry(int(ids[r]), "dropped", int(rng.integers(1, 4))) for r in dropped]
        users.append({"entries": entries, "held_out": int(ids[held_out]), "cluster": c})
    return users


def diversity(genre_lists: list[list[str]]) -> tuple[float, float]:
    """(mean pairwise genre distance 1 - Jaccard, distinct genres) within one list."""
    sets = [set(g) for g in genre_lists]
    dists = []
    for a, b in combinations(sets, 2):
        union = a | b
        dists.append(1 - len(a & b) / len(union) if union else 0.0)
    return (float(np.mean(dists)) if dists else 0.0), float(len(set().union(*sets)) if sets else 0)


def wilson(hits: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return 0.0, 0.0
    p = hits / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return centre - half, centre + half


def evaluate(recommend, users: list[dict], genres_of: dict[int, list[str]]) -> dict:
    hits = {k: 0 for k in CUTOFFS}
    dist, distinct = [], []
    for u in users:
        ranked = recommend(u["entries"])
        ids = [r for r in ranked]
        for k in CUTOFFS:
            hits[k] += u["held_out"] in ids[:k]
        d, n = diversity([genres_of[i] for i in ids[:10]])
        dist.append(d)
        distinct.append(n)
    n = len(users)
    return {
        "hit": {k: hits[k] / n for k in CUTOFFS},
        "ci10": wilson(hits[10], n),
        "diversity": float(np.mean(dist)),
        "distinct": float(np.mean(distinct)),
    }


def model_recommender(model: Model):
    return lambda entries: [r.anilist_id for r in model.recommend(entries, limit=max(CUTOFFS))]


def popularity_recommender(df: pd.DataFrame):
    ranked = df.sort_values("popularity", ascending=False)["id"].tolist()

    def rec(entries):
        seen = {e.anilist_id for e in entries}
        return [i for i in ranked if i not in seen][: max(CUTOFFS)]

    return rec


def random_recommender(df: pd.DataFrame, rng):
    ids = df["id"].to_numpy()

    def rec(entries):
        seen = {e.anilist_id for e in entries}
        pick = rng.permutation(ids)
        return [int(i) for i in pick if int(i) not in seen][: max(CUTOFFS)]

    return rec


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def row(name: str, r: dict) -> str:
    lo, hi = r["ci10"]
    return (
        f"| {name} | {pct(r['hit'][10])} ({pct(lo)} to {pct(hi)}) | {pct(r['hit'][20])} | {pct(r['hit'][50])} "
        f"| {r['diversity']:.2f} | {r['distinct']:.1f} |"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--users", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--clusters", type=int, default=12)
    args = parser.parse_args()

    df = pd.read_parquet(CATALOGUE_PATH).reset_index(drop=True)
    rng = np.random.default_rng(args.seed)
    labels = genre_clusters(df, args.clusters, args.seed)
    users = make_users(df, labels, args.users, rng)
    genres_of = {int(i): list(g) for i, g in zip(df["id"], df["genres"])}
    print(f"{len(df)} shows, {args.clusters} genre clusters, {len(users)} synthetic users")

    results = {
        "Random": evaluate(random_recommender(df, np.random.default_rng(args.seed + 1)), users, genres_of),
        "Most popular": evaluate(popularity_recommender(df), users, genres_of),
    }
    for name, weights in CONFIGS.items():
        model = Model.build(df, weights, neighbours=1)
        results[name] = evaluate(model_recommender(model), users, genres_of)
        print(f"  {name}: hit rate@10 {pct(results[name]['hit'][10])}")

    full = results["Full model (default weights)"]
    pop = results["Most popular"]
    lift = full["hit"][10] / pop["hit"][10] if pop["hit"][10] else float("inf")
    lines = [
        "# Recommender evaluation",
        "",
        f"Generated {datetime.now(timezone.utc):%Y-%m-%d} by `python evaluate.py --users {args.users} --seed {args.seed} --clusters {args.clusters}`.",
        "",
        "## Setup",
        "",
        f"- Catalogue: {len(df)} popular non-adult anime from AniList.",
        f"- {len(users)} synthetic users, each built from one of {args.clusters} genre clusters (k-means on genres): "
        "10 completed and 2 watching shows from the cluster, 3 plan-to-watch from anywhere, 2 dropped from other clusters.",
        "- One more completed show from the same cluster is held out. A hit means the held-out show is in the top N recommendations "
        "(never counting shows already on the list).",
        "- Genre diversity is for the top 10: mean pairwise genre distance (1 minus Jaccard overlap, higher means more varied) "
        "and the average number of distinct genres.",
        f"- Seed {args.seed}. Hit rate@10 shows a 95% Wilson interval.",
        "",
        "## Results",
        "",
        "| Model | Hit rate@10 (95% interval) | Hit rate@20 | Hit rate@50 | Genre distance | Distinct genres |",
        "|---|---|---|---|---|---|",
    ]
    for name in ("Random", "Most popular", *CONFIGS):
        lines.append(row(name, results[name]))
    lines += [
        "",
        f"The full model's hit rate@10 is **{pct(full['hit'][10])}**, about **{lift:.1f}x** the most-popular baseline "
        f"({pct(pop['hit'][10])}) and far above random ({pct(results['Random']['hit'][10])}).",
        "",
        "## Caveats",
        "",
        "- Absolute hit rates are low by design: a taste cluster holds hundreds of shows that would all be reasonable picks, "
        "and only one specific show is held out. Compare each row with the baselines rather than with 100%.",
        "- The top 10 is fairly genre-homogeneous for the content models (genre distance well below random's), which is what "
        "a content-based model does. Adding a diversity re-ranking step is a possible next improvement.",
        "- The profiles are synthetic and built from genre clusters, so models that use genres are favoured by construction, "
        "especially the genres-only row. Read the table as 'does the model recover a held-out show of the same taste', "
        "not as proof that real users would like the results.",
        "- Held-out shows are sampled by popularity, which also helps the most-popular baseline.",
        "- Sequels and spin-offs of watched shows can appear in the results (their descriptions and tags are near-identical). "
        "That is reasonable for 'similar', but it can inflate hits when a franchise has several entries in one cluster.",
        "- There is no real watchlist data yet. Collaborative filtering from real users is a later step.",
        "",
    ]
    REPORT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {REPORT}")


if __name__ == "__main__":
    main()
