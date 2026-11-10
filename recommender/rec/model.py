"""The content-based recommender: similar shows, recommendations from a watchlist, and sequels to continue."""

from __future__ import annotations

import json
import re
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
    POOL,
    RATING_WEIGHTS,
    RELATIONS_PATH,
    STATUS_WEIGHTS,
    mmr_lambda_from_env,
)
from .features import build_features
from .franchise import build_franchises
from .similarity import top_neighbours

_WORD = re.compile(r"[^\W_]+")  # runs of letters and digits, any script

# Which kind of entry stands for a franchise, and which sequel to suggest first.
FORMAT_PRIORITY = {"TV": 0, "TV_SHORT": 1, "ONA": 2, "MOVIE": 3, "OVA": 4}
SEEN_STATUSES = {"completed", "watching", "dropped"}


@dataclass
class Result:
    anilist_id: int
    score: float
    reason: str


@dataclass
class WatchEntry:
    anilist_id: int
    status: str | None  # None for a show the user rated but never put on their watchlist
    progress: int = 0
    rating: int | None = None  # the user's own 1-10 score


class Model:
    def __init__(
        self,
        df: pd.DataFrame,
        X: sparse.csr_matrix,
        nb_idx: np.ndarray,
        nb_scores: np.ndarray,
        meta: dict | None = None,
        edges: pd.DataFrame | None = None,
        mmr_lambda: float | None = None,
    ):
        self.df = df.reset_index(drop=True)
        self.X = X.tocsr()
        self.nb_idx = nb_idx
        self.nb_scores = nb_scores
        self.meta = meta or {}
        self.mmr_lambda = mmr_lambda_from_env() if mmr_lambda is None else mmr_lambda
        self.ids = self.df["id"].to_numpy()
        self.row_of = {int(i): r for r, i in enumerate(self.ids)}
        self.titles = [
            (en or ro or f"Anime {i}") for en, ro, i in zip(self.df["title_english"], self.df["title_romaji"], self.ids)
        ]
        # Title search: each show's English and romaji titles, case-folded, and the words in them.
        self.title_text = [
            [t.casefold() for t in (en, ro) if isinstance(t, str) and t]
            for en, ro in zip(self.df["title_english"], self.df["title_romaji"])
        ]
        self.title_words = [{w for t in texts for w in _WORD.findall(t)} for texts in self.title_text]
        self.popularity = pd.to_numeric(self.df["popularity"], errors="coerce").fillna(0).to_numpy()
        self.genres = [list(g) if g is not None else [] for g in self.df["genres"]]
        self.episodes = self.df["episodes"].to_numpy()

        # Franchises: connected components over sequel/prequel/side story/... links.
        by_id = build_franchises(self.ids, edges)
        self.franchise = np.array([by_id[int(i)] for i in self.ids])
        members: dict[int, list[int]] = {}
        for row, f in enumerate(self.franchise):
            members.setdefault(int(f), []).append(row)
        self.members = members
        self.rep = {f: self._main_entry(rows) for f, rows in members.items()}
        self.sequels: dict[int, list[tuple[int, str]]] = {}
        if edges is not None and len(edges):
            for s, t, fmt in edges.loc[edges["type"] == "SEQUEL", ["source", "target", "target_format"]].itertuples(index=False):
                if fmt in FORMAT_PRIORITY:
                    self.sequels.setdefault(int(s), []).append((int(t), fmt))

    def _main_entry(self, rows: list[int]) -> int:
        """The entry that stands for a franchise: a TV series if there is one, the earliest, then the most popular."""

        def key(r: int):
            fmt = self.df["format"].iloc[r]
            year = self.df["year"].iloc[r]
            pop = self.df["popularity"].iloc[r]
            return (
                FORMAT_PRIORITY.get(fmt, 9),
                year if year is not None and not pd.isna(year) else 9999,
                -(pop if pop is not None and not pd.isna(pop) else 0),
            )

        return min(rows, key=key)

    def __len__(self) -> int:
        return len(self.ids)

    def __contains__(self, anilist_id: int) -> bool:
        return anilist_id in self.row_of

    # ---- ranking: franchise grouping and MMR re-ranking ------------------------

    def _mmr(self, rows: list[int], relevance: np.ndarray, limit: int, lam: float) -> list[int]:
        """Indices into `rows`, picked by maximal marginal relevance (lam=1 is plain relevance order)."""
        n = len(rows)
        limit = min(limit, n)
        if lam >= 1.0 or n <= 1:
            return list(np.argsort(-relevance)[:limit])
        span = float(relevance.max() - relevance.min())
        rel = (relevance - relevance.min()) / span if span > 0 else np.ones(n)
        V = self.X[rows]
        sim = (V @ V.T).toarray()
        chosen = [int(np.argmax(rel))]
        closest = sim[:, chosen[0]].copy()  # similarity to the nearest pick so far
        while len(chosen) < limit:
            mmr = lam * rel - (1 - lam) * closest
            mmr[chosen] = -np.inf
            nxt = int(np.argmax(mmr))
            chosen.append(nxt)
            closest = np.maximum(closest, sim[:, nxt])
        return chosen

    def _pick(self, scores: np.ndarray, limit: int, lam: float, franchise: bool) -> list[tuple[int, float]]:
        """[(row, relevance)] best first. `scores` has -inf for rows that must not appear.

        With franchise=True a franchise shows up at most once, as its main entry, scored by its best member.
        """
        valid = np.flatnonzero(np.isfinite(scores))
        if len(valid) == 0 or limit <= 0:
            return []
        if len(valid) > POOL:
            valid = valid[np.argpartition(-scores[valid], POOL)[:POOL]]
        if franchise:
            best: dict[int, float] = {}
            for r in valid:
                f = int(self.franchise[r])
                if scores[r] > best.get(f, -np.inf):
                    best[f] = float(scores[r])
            rows = [self.rep[f] for f in best]
            relevance = np.array(list(best.values()), dtype=np.float32)
        else:
            rows = [int(r) for r in valid]
            relevance = scores[valid].astype(np.float32)
        return [(rows[i], float(relevance[i])) for i in self._mmr(rows, relevance, limit, lam)]

    # ---- title search ----------------------------------------------------

    def search_titles(self, query: str, limit: int = 24) -> list[int]:
        """AniList ids of shows whose title words start with every word of `query`, best first.

        "fri" finds "Sousou no Frieren"; "one pi" finds "ONE PIECE". Titles that start with the query come
        first, then the most popular. Used when AniList's own search, which is patchy for partial words, has nothing.
        """
        words = _WORD.findall(query.casefold())
        if not words:
            return []
        phrase = " ".join(words)
        hits = []
        for row, have in enumerate(self.title_words):
            if all(any(h.startswith(w) for h in have) for w in words):
                starts = any(" ".join(_WORD.findall(t)).startswith(phrase) for t in self.title_text[row])
                hits.append((0 if starts else 1, -float(self.popularity[row]), row))
        hits.sort()
        return [int(self.ids[row]) for _, _, row in hits[:limit]]

    # ---- similar shows ----------------------------------------------------

    def similar(self, anilist_id: int, limit: int = 20, mmr_lambda: float | None = None, franchise: bool = True) -> list[Result]:
        """Similar shows, never from the show's own franchise, at most one per franchise.

        Raises KeyError for ids that aren't in the catalogue.
        """
        row = self.row_of[anilist_id]
        lam = self.mmr_lambda if mmr_lambda is None else mmr_lambda
        own = set(self.members[int(self.franchise[row])]) if franchise else {row}

        # Fast path: the precomputed neighbours. If grouping leaves too few, score the whole catalogue.
        scores = np.full(len(self), -np.inf, dtype=np.float32)
        for j, s in zip(self.nb_idx[row], self.nb_scores[row]):
            if int(j) not in own:
                scores[j] = s
        picks = self._pick(scores, limit, lam, franchise)
        if len(picks) < limit:
            scores = np.asarray((self.X @ self.X[row].T).todense()).ravel().astype(np.float32)
            scores[list(own)] = -np.inf
            picks = self._pick(scores, limit, lam, franchise)
        reason = f"Similar to {self.titles[row]}"
        return [Result(int(self.ids[r]), s, reason) for r, s in picks]

    # ---- recommendations from a watchlist ----------------------------------

    def entry_weight(self, entry: WatchEntry, row: int) -> float:
        """How strongly one entry pulls the profile (negative pushes away). A clear rating beats the status."""
        if entry.rating in RATING_WEIGHTS:
            return RATING_WEIGHTS[entry.rating]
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

    def recommend(self, entries: list[WatchEntry], limit: int = 20, mmr_lambda: float | None = None, franchise: bool = True) -> list[Result]:
        """Shows closest to the user's taste. Franchises already on the list never appear; one show per franchise."""
        vec, weighted, seen = self.profile(entries)
        if vec is None:
            return []
        norm = float(np.sqrt(vec.multiply(vec).sum()))
        if norm == 0.0:
            return []
        lam = self.mmr_lambda if mmr_lambda is None else mmr_lambda
        scores = np.asarray((self.X @ vec.T).todense()).ravel().astype(np.float32) / norm
        excluded = set(seen)
        if franchise:
            for r in seen:
                excluded.update(self.members[int(self.franchise[r])])
        scores[list(excluded)] = -np.inf
        picks = self._pick(scores, limit, lam, franchise)
        if not picks:
            return []

        # Explain each pick by the liked show that pulled it in most.
        liked = [(r, w) for r, w in weighted if w > 0]
        liked_rows = [r for r, _ in liked]
        liked_w = np.array([w for _, w in liked], dtype=np.float32)
        pull = (self.X[[r for r, _ in picks]] @ self.X[liked_rows].T).toarray() * liked_w
        return [
            Result(int(self.ids[r]), s, f"Because you liked {self.titles[liked_rows[int(np.argmax(pull[t]))]]}")
            for t, (r, s) in enumerate(picks)
        ]

    # ---- continue the story --------------------------------------------------

    def nearly_finished(self, entry: WatchEntry) -> bool:
        """A show being watched counts as nearly done at 80% of its episodes, or within 2 episodes of the end."""
        row = self.row_of.get(entry.anilist_id)
        episodes = self.episodes[row] if row is not None else None
        if episodes is None or pd.isna(episodes) or episodes <= 0 or entry.progress < 1:
            return False  # unknown length or not started: can't tell
        return bool(entry.progress >= 0.8 * episodes or entry.progress >= episodes - 2)

    def continue_story(self, entries: list[WatchEntry], limit: int = 20) -> list[Result]:
        """The next sequel to watch for each completed show, and for each show being watched once it is nearly finished.

        Shows in progress come first. A sequel already completed, being watched or dropped is skipped; one on
        plan-to-watch still counts. Sequels outside the catalogue are included, since the link comes from AniList.
        """
        done = {e.anilist_id for e in entries if e.status in SEEN_STATUSES}
        ordered = [e for e in entries if e.status == "watching" and self.nearly_finished(e)]
        ordered += [e for e in entries if e.status == "completed"]
        results: list[Result] = []
        used: set[int] = set()
        for e in ordered:
            options = [(t, fmt) for t, fmt in self.sequels.get(e.anilist_id, []) if t not in done and t not in used]
            if not options:
                continue
            target = min(options, key=lambda o: FORMAT_PRIORITY[o[1]])[0]
            used.add(target)
            title = self.titles[self.row_of[e.anilist_id]]
            results.append(Result(target, 1.0, f"Sequel to {title}"))
            if len(results) >= limit:
                break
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
        edges = pd.read_parquet(RELATIONS_PATH) if RELATIONS_PATH.exists() else None
        return cls(df, X, nb["idx"], nb["scores"], meta, edges)

    @classmethod
    def build(
        cls,
        df: pd.DataFrame,
        weights: dict[str, float] | None = None,
        neighbours: int = NEIGHBOURS,
        edges: pd.DataFrame | None = None,
        mmr_lambda: float | None = None,
    ) -> "Model":
        weights = {**DEFAULT_WEIGHTS, **(weights or {})}
        df = df.reset_index(drop=True)
        X = build_features(df, weights)
        idx, scores = top_neighbours(X, neighbours)
        meta = {"weights": weights, "shows": len(df), "features": int(X.shape[1]), "neighbours": int(idx.shape[1])}
        model = cls(df, X, idx, scores, meta, edges, mmr_lambda)
        model.meta["franchises"] = len(model.members)
        return model
