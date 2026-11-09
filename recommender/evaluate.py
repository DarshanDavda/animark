"""Offline evaluation on synthetic user profiles. Writes EVALUATION.md.

    python evaluate.py [--users 1000] [--seed 7] [--clusters 12]

How it works
  1. Cluster the catalogue by genre (k-means on genre one-hot vectors). A cluster is
     a "taste", e.g. dark fantasy/action or romance/slice of life.
  2. A synthetic user picks one cluster and gets a watchlist: 10 completed and 2 watching
     shows from the cluster (sampled by popularity, because people watch popular shows),
     3 plan-to-watch from anywhere and 2 dropped from other clusters.
  3. One more completed show from the same cluster is held out, and nothing from its
     franchise is on the watchlist (so it can't be guessed from a sequel the user watched).
     The recommender sees the watchlist without it.

A hit means the held-out show's franchise appears in the top 10. Counting the franchise
rather than the exact entry keeps "before" and "after" comparable: with franchise grouping
a franchise is represented by its main TV entry, so a held-out sequel or movie can only be
found through its franchise.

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

from rec.config import CATALOGUE_PATH, DEFAULT_MMR_LAMBDA, DEFAULT_WEIGHTS, RELATIONS_PATH
from rec.model import Model, WatchEntry

REPORT = Path(__file__).parent / "EVALUATION.md"
TOP = 10

ABLATIONS = {
    "Genres only": {"genres": 1, "tags": 0, "studios": 0, "description": 0},
    "Description only": {"genres": 0, "tags": 0, "studios": 0, "description": 1},
    "Genres + tags": {"genres": 0.5, "tags": 0.5, "studios": 0, "description": 0},
    "Genres + tags + studios": {"genres": 0.4, "tags": 0.4, "studios": 0.2, "description": 0},
    "All four groups (default weights)": DEFAULT_WEIGHTS,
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
    if len(rows) == 0:
        return []
    p = weights[rows] / weights[rows].sum()
    return [int(r) for r in rng.choice(rows, size=min(n, len(rows)), replace=False, p=p)]


def make_users(df: pd.DataFrame, labels: np.ndarray, franchise: np.ndarray, n_users: int, rng) -> list[dict]:
    pop = np.sqrt(df["popularity"].fillna(1).to_numpy(dtype=float) + 1)
    sizes = np.bincount(labels)
    usable = [c for c, s in enumerate(sizes) if s >= 40]
    ids = df["id"].to_numpy()
    episodes = df["episodes"].to_numpy()
    everyone = np.arange(len(df))
    users = []
    for _ in range(n_users):
        c = int(rng.choice(usable))
        in_c = np.flatnonzero(labels == c)
        held_out = sample(rng, in_c, pop, 1)[0]
        # Nothing from the held-out show's franchise may be on the watchlist.
        allowed = everyone[franchise != franchise[held_out]]
        taste = sample(rng, np.intersect1d(in_c, allowed), pop, 12)
        completed, watching = taste[:10], taste[10:12]
        taken = set(taste) | {held_out}
        plan = [r for r in sample(rng, allowed, pop, 6) if r not in taken][:3]
        taken |= set(plan)
        dropped = [r for r in sample(rng, np.intersect1d(np.flatnonzero(labels != c), allowed), pop, 4) if r not in taken][:2]
        total = lambda r: int(episodes[r]) if not pd.isna(episodes[r]) else 12  # noqa: E731
        entries = [WatchEntry(int(ids[r]), "completed", total(r)) for r in completed]
        entries += [WatchEntry(int(ids[r]), "watching", int(rng.integers(1, max(2, total(r))))) for r in watching]
        entries += [WatchEntry(int(ids[r]), "plan_to_watch", 0) for r in plan]
        entries += [WatchEntry(int(ids[r]), "dropped", int(rng.integers(1, 4))) for r in dropped]
        users.append({"entries": entries, "held_out": int(ids[held_out])})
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


def evaluate(recommend, users: list[dict], genres_of: dict[int, list[str]], franchise_of: dict[int, int]) -> dict:
    franchise_hits = exact_hits = 0
    dist, distinct, franchises = [], [], []
    for u in users:
        ranked = recommend(u["entries"])[:TOP]
        fr = [franchise_of[i] for i in ranked]
        franchise_hits += franchise_of[u["held_out"]] in fr
        exact_hits += u["held_out"] in ranked
        d, n = diversity([genres_of[i] for i in ranked])
        dist.append(d)
        distinct.append(n)
        franchises.append(len(set(fr)))
    n = len(users)
    return {
        "hit": franchise_hits / n,
        "ci": wilson(franchise_hits, n),
        "exact": exact_hits / n,
        "diversity": float(np.mean(dist)),
        "distinct": float(np.mean(distinct)),
        "franchises": float(np.mean(franchises)),
    }


def pct(x: float) -> str:
    return f"{100 * x:.1f}%"


def row(name: str, r: dict) -> str:
    lo, hi = r["ci"]
    return (
        f"| {name} | {pct(r['hit'])} ({pct(lo)} to {pct(hi)}) | {pct(r['exact'])} | {r['diversity']:.2f} "
        f"| {r['distinct']:.1f} | {r['franchises']:.1f} |"
    )


HEADER = [
    "| Model | Hit rate@10, franchise (95% interval) | Hit rate@10, exact show | Genre distance | Distinct genres | Distinct franchises |",
    "|---|---|---|---|---|---|",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--users", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--clusters", type=int, default=12)
    args = parser.parse_args()

    df = pd.read_parquet(CATALOGUE_PATH).reset_index(drop=True)
    edges = pd.read_parquet(RELATIONS_PATH) if RELATIONS_PATH.exists() else None
    if edges is None:
        raise SystemExit(f"{RELATIONS_PATH} not found. Run fetch_relations.py first.")
    rng = np.random.default_rng(args.seed)
    full = Model.build(df, DEFAULT_WEIGHTS, neighbours=1, edges=edges)
    labels = genre_clusters(df, args.clusters, args.seed)
    users = make_users(df, labels, full.franchise, args.users, rng)
    genres_of = {int(i): list(g) for i, g in zip(df["id"], df["genres"])}
    franchise_of = {int(i): int(f) for i, f in zip(full.ids, full.franchise)}
    sizes = pd.Series(full.franchise).value_counts()
    print(f"{len(df)} shows in {len(full.members)} franchises (largest {sizes.iloc[0]}), {args.clusters} genre clusters, {len(users)} users")

    def run(model, **kw):
        return evaluate(lambda entries: [r.anilist_id for r in model.recommend(entries, limit=TOP, **kw)], users, genres_of, franchise_of)

    ids = df["id"].to_numpy()
    by_popularity = df.sort_values("popularity", ascending=False)["id"].tolist()
    brng = np.random.default_rng(args.seed + 1)

    def popular(entries):
        seen = {e.anilist_id for e in entries}
        return [i for i in by_popularity if i not in seen][:TOP]

    def random_pick(entries):
        seen = {e.anilist_id for e in entries}
        return [int(i) for i in brng.permutation(ids) if int(i) not in seen][:TOP]

    lam = DEFAULT_MMR_LAMBDA
    main_rows = {
        "Before: no franchise handling, no MMR": run(full, franchise=False, mmr_lambda=1.0),
        "Franchise grouping only": run(full, franchise=True, mmr_lambda=1.0),
        f"Franchise grouping + MMR (lambda {lam}), after": run(full, franchise=True, mmr_lambda=lam),
    }
    sweep = {x: run(full, franchise=True, mmr_lambda=x) for x in (0.9, 0.7, 0.5, 0.3) if x != lam}
    baselines = {
        "Random": evaluate(random_pick, users, genres_of, franchise_of),
        "Most popular": evaluate(popular, users, genres_of, franchise_of),
    }
    ablations = {}
    for name, weights in ABLATIONS.items():
        model = Model.build(df, weights, neighbours=1, edges=edges)
        ablations[name] = run(model, franchise=True, mmr_lambda=lam)
        print(f"  {name}: {pct(ablations[name]['hit'])}")

    before = main_rows["Before: no franchise handling, no MMR"]
    after = main_rows[f"Franchise grouping + MMR (lambda {lam}), after"]
    pop = baselines["Most popular"]
    lines = [
        "# Recommender evaluation",
        "",
        f"Generated {datetime.now(timezone.utc):%Y-%m-%d} by `python evaluate.py --users {args.users} --seed {args.seed} --clusters {args.clusters}`.",
        "",
        "## Setup",
        "",
        f"- Catalogue: {len(df)} popular non-adult anime from AniList, grouped into {len(full.members)} franchises "
        f"(connected components over SEQUEL, PREQUEL, PARENT, SIDE_STORY, SPIN_OFF, ALTERNATIVE and SUMMARY links; the largest has {sizes.iloc[0]} entries).",
        f"- {len(users)} synthetic users, each built from one of {args.clusters} genre clusters (k-means on genres): "
        "10 completed and 2 watching shows from the cluster, 3 plan-to-watch from anywhere, 2 dropped from other clusters.",
        "- One more completed show from the same cluster is held out, and nothing from its franchise is on the watchlist.",
        "- **Hit rate@10 (franchise)**: the held-out show's franchise is among the top 10. This is the headline number because, "
        "after grouping, a franchise is represented by its main TV entry. **Exact show** counts only the held-out entry itself.",
        "- Genre distance is the mean pairwise genre distance (1 minus Jaccard overlap, higher is more varied) within the top 10, "
        "with the average number of distinct genres. Distinct franchises is how many different franchises the 10 results come from.",
        f"- Seed {args.seed}. Intervals are 95% Wilson intervals.",
        "",
        "## Before and after franchise grouping and MMR",
        "",
        *HEADER,
        *[row(n, r) for n, r in main_rows.items()],
        "",
        f"Franchise-level hit rate@10 goes from **{pct(before['hit'])}** to **{pct(after['hit'])}**, "
        f"genre distance from **{before['diversity']:.2f}** to **{after['diversity']:.2f}**, and the top 10 now comes from "
        f"**{after['franchises']:.1f}** different franchises instead of {before['franchises']:.1f}.",
        "",
        "### MMR lambda",
        "",
        "Lambda 1.0 is pure relevance; lower values trade relevance for variety. The default is "
        f"{lam}, set with the `MMR_LAMBDA` environment variable or per request.",
        "",
        *HEADER,
        *[
            row(f"Lambda {x}" + (" (default)" if x == lam else " (no MMR)" if x == 1.0 else ""), r)
            for x, r in sorted({1.0: main_rows["Franchise grouping only"], lam: after, **sweep}.items(), reverse=True)
        ],
        "",
        f"**Why {lam}.** In this simulation, lower lambda scored best (lambda 0.3 has the highest hit rate and genre distance), "
        "but that is partly an artifact: every synthetic user likes a whole genre cluster, so spreading the picks across it "
        "helps by construction. Real users have narrower tastes, and a low lambda would push less relevant shows into their top 10. "
        f"A middle value ({lam}) was chosen over the best simulated one: it still adds visible variety "
        f"(genre distance {main_rows['Franchise grouping only']['diversity']:.2f} to {after['diversity']:.2f}) without leaning on the simulation's bias. "
        "Revisit it when there is real watchlist data.",
        "",
        "## Baselines and feature groups",
        "",
        *HEADER,
        *[row(n, r) for n, r in baselines.items()],
        *[row(f"{n} (franchise grouping + MMR {lam})", r) for n, r in ablations.items()],
        "",
        f"The default model's franchise-level hit rate@10 is **{pct(after['hit'])}**, about **{after['hit'] / pop['hit']:.1f}x** the "
        f"most-popular baseline ({pct(pop['hit'])}) and far above random ({pct(baselines['Random']['hit'])}).",
        "",
        "## Notes and caveats",
        "",
        "- **Earlier numbers are not comparable.** The first version of this report (4.6% hit rate@10 for the full model) counted the exact show "
        "and allowed the held-out show's sequels to sit on the watchlist, which made it easy to find. This report removes that leak, "
        "so its 'before' row is lower than the old figure.",
        "- Absolute hit rates are low by design: a taste cluster holds hundreds of equally reasonable shows and only one is held out. "
        "Compare each row with the baselines rather than with 100%.",
        "- The profiles are synthetic and built from genre clusters, so models that use genres are favoured by construction, "
        "especially the genres-only row. Read the table as 'does the model recover a held-out show of the same taste', "
        "not as proof that real users would like the results.",
        "- Held-out shows are sampled by popularity, which also helps the most-popular baseline.",
        "- Most of the improvement comes from franchise grouping: the old top 10 spent slots on several entries of one franchise. "
        f"MMR at the default lambda of {lam} changes the hit rate by less than the interval width while raising genre distance. "
        "Lower lambda raised both further here, which says as much about the simulated users as about the model (see 'Why' above), "
        "so lambda is configurable.",
        f"- The most-popular baseline is not grouped by franchise (it shows {pop['franchises']:.1f} distinct franchises).",
        "- There is no real watchlist data yet. Collaborative filtering from real users is a later step.",
        "",
    ]
    REPORT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {REPORT}")


if __name__ == "__main__":
    main()
