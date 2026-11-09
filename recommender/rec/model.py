"""The content-based recommender: similar shows, and recommendations from a watchlist."""

from __future__ import annotations

import json
from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy import sparse

from .config import (
    CATALOGUE_PATH,
    DEFAULT_WEIGHTS,
    FEATURES_PATH,
    META_PATH,
    NEIGHBOURS,
    NEIGHBOURS_PATH,
    STATUS_WEIGHTS,
)
from .features import build_features, tag_values
from .similarity import top_neighbours


@dataclass
class Result:
    anilist_id: int
    score: float
    reason: str


@dataclass
class WatchEntry:
    anilist_id: int
    status: str
    progress: int = 0


class Model:
    def __init__(self, df: pd.DataFrame, X: sparse.csr_matrix, nb_idx: np.ndarray, nb_scores: np.ndarray, meta: dict | None = None):
        self.df = df.reset_index(drop=True)
        self.X = X.tocsr()
        self.nb_idx = nb_idx
        self.nb_scores = nb_scores
        self.meta = meta or {}
        self.ids = self.df["id"].to_numpy()
        self.row_of = {int(i): r for r, i in enumerate(self.ids)}
        self.titles = [
            (en or ro or f"Anime {i}") for en, ro, i in zip(self.df["title_english"], self.df["title_romaji"], self.ids)
        ]
        self.genres = [list(g) if g is not None else [] for g in self.df["genres"]]
        self.studios = [list(s) if s is not None else [] for s in self.df["studios"]]
        self.tags = [tag_values(t) for t in self.df["tags"]]
        self.episodes = self.df["episodes"].to_numpy()

    def __len__(self) -> int:
        return len(self.ids)

    def __contains__(self, anilist_id: int) -> bool:
        return anilist_id in self.row_of

    # ---- reasons ----------------------------------------------------------

    def reason(self, source_row: int, candidate_row: int) -> str:
        """'Similar to <source>: shared genres, Studio X' (or shared tags if no genres match)."""
        cand_genres = set(self.genres[candidate_row])
        parts = [g for g in self.genres[source_row] if g in cand_genres][:3]
        if not parts:
            shared = set(self.tags[source_row]) & set(self.tags[candidate_row])
            shared = sorted(shared, key=lambda t: -min(self.tags[source_row][t], self.tags[candidate_row][t]))
            parts = shared[:2]
        studio = next((s for s in self.studios[source_row] if s in self.studios[candidate_row]), None)
        if studio:
            parts.append(f"Studio {studio}")
        title = self.titles[source_row]
        return f"Similar to {title}: {', '.join(parts)}" if parts else f"Similar to {title}"

    # ---- similar shows ----------------------------------------------------

    def similar(self, anilist_id: int, limit: int = 20) -> list[Result]:
        """The most similar shows from the precomputed neighbours. Raises KeyError for unknown ids."""
        row = self.row_of[anilist_id]
        k = max(0, min(limit, self.nb_idx.shape[1]))
        return [
            Result(int(self.ids[j]), float(s), self.reason(row, int(j)))
            for j, s in zip(self.nb_idx[row][:k], self.nb_scores[row][:k])
        ]

    # ---- recommendations from a watchlist ----------------------------------

    def entry_weight(self, entry: WatchEntry, row: int) -> float:
        """How strongly one watchlist entry pulls the profile (negative pushes away)."""
        base = STATUS_WEIGHTS.get(entry.status)
        if base is None:
            return 0.0
        episodes = self.episodes[row]
        known = episodes is not None and not pd.isna(episodes) and episodes > 0
        fraction = min(max(entry.progress, 0) / episodes, 1.0) if known else 0.5
        if entry.status == "watching":
            return base * (0.5 + 0.5 * fraction)  # barely started counts for less
        if entry.status == "dropped" and fraction >= 0.5:
            return base / 2  # watched most of it: a weaker signal against
        return base

    def profile(self, entries: list[WatchEntry]) -> tuple[sparse.csr_matrix | None, list[tuple[int, float]], set[int]]:
        """(profile vector or None, [(row, weight)] for entries that matter, rows already on the list)."""
        seen: set[int] = set()
        weighted: list[tuple[int, float]] = []
        for e in entries:
            row = self.row_of.get(e.anilist_id)
            if row is None:
                continue
            seen.add(row)
            w = self.entry_weight(e, row)
            if w != 0.0:
                weighted.append((row, w))
        if not any(w > 0 for _, w in weighted):
            return None, weighted, seen  # nothing to learn taste from
        rows = [r for r, _ in weighted]
        vec = sparse.csr_matrix(np.array([w for _, w in weighted], dtype=np.float32)) @ self.X[rows]
        return vec, weighted, seen

    def recommend(self, entries: list[WatchEntry], limit: int = 20) -> list[Result]:
        """Shows closest to the user's taste, never ones already on the list."""
        vec, weighted, seen = self.profile(entries)
        if vec is None:
            return []
        norm = float(np.sqrt(vec.multiply(vec).sum()))
        if norm == 0.0:
            return []
        scores = np.asarray((self.X @ vec.T).todense()).ravel() / norm
        scores[list(seen)] = -np.inf
        limit = max(0, min(limit, len(self) - len(seen)))
        if limit == 0:
            return []
        top = np.argpartition(-scores, limit - 1)[:limit]
        top = top[np.argsort(-scores[top])]

        # Explain each pick by the liked show that pulled it in most.
        liked = [(r, w) for r, w in weighted if w > 0]
        liked_rows = [r for r, _ in liked]
        liked_w = np.array([w for _, w in liked], dtype=np.float32)
        pull = (self.X[top] @ self.X[liked_rows].T).toarray() * liked_w
        results = []
        for t, row in enumerate(top):
            source = liked_rows[int(np.argmax(pull[t]))]
            results.append(Result(int(self.ids[row]), float(scores[row]), self.reason(source, int(row))))
        return results

    # ---- saving and loading -------------------------------------------------

    def save(self) -> None:
        sparse.save_npz(FEATURES_PATH, self.X)
        np.savez_compressed(NEIGHBOURS_PATH, idx=self.nb_idx, scores=self.nb_scores, ids=self.ids)
        META_PATH.write_text(json.dumps(self.meta, indent=2), encoding="utf-8")

    @classmethod
    def load(cls) -> "Model":
        df = pd.read_parquet(CATALOGUE_PATH)
        X = sparse.load_npz(FEATURES_PATH)
        nb = np.load(NEIGHBOURS_PATH)
        if not np.array_equal(nb["ids"], df["id"].to_numpy()):
            raise RuntimeError("Model files don't match the catalogue. Run build_model.py again.")
        meta = json.loads(META_PATH.read_text(encoding="utf-8")) if META_PATH.exists() else {}
        return cls(df, X, nb["idx"], nb["scores"], meta)

    @classmethod
    def build(cls, df: pd.DataFrame, weights: dict[str, float] | None = None, neighbours: int = NEIGHBOURS) -> "Model":
        weights = {**DEFAULT_WEIGHTS, **(weights or {})}
        df = df.reset_index(drop=True)
        X = build_features(df, weights)
        idx, scores = top_neighbours(X, neighbours)
        return cls(df, X, idx, scores, {"weights": weights, "shows": len(df), "features": int(X.shape[1]), "neighbours": int(idx.shape[1])})
