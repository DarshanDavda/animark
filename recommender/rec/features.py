"""Feature vectors for every show: genres, weighted tags, studios and description TF-IDF."""

from __future__ import annotations

import html
import re

import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from .config import DEFAULT_WEIGHTS, GROUPS, MIN_TAG_RANK

_TAGS = re.compile(r"<[^>]+>")
_SOURCE = re.compile(r"\(\s*source:[^)]*\)", re.IGNORECASE)
_NOTE = re.compile(r"\bnotes?:.*$", re.IGNORECASE | re.DOTALL)
_SPACES = re.compile(r"\s+")


def clean_description(text: str | None) -> str:
    """Plain lower-case text: no HTML, no '(Source: ...)' credits, no trailing 'Note:' blocks."""
    if not text:
        return ""
    text = html.unescape(_TAGS.sub(" ", text))
    text = _SOURCE.sub(" ", text)
    text = _NOTE.sub(" ", text)
    return _SPACES.sub(" ", text).strip().lower()


def _bag(rows: list[dict[str, float]], vocab: dict[str, int]) -> sparse.csr_matrix:
    """Sparse matrix from one {feature: value} dict per show."""
    indptr, indices, data = [0], [], []
    for row in rows:
        for name, value in row.items():
            j = vocab.get(name)
            if j is not None:
                indices.append(j)
                data.append(value)
        indptr.append(len(indices))
    return sparse.csr_matrix((data, indices, indptr), shape=(len(rows), len(vocab)), dtype=np.float32)


def _vocab(rows: list[dict[str, float]]) -> dict[str, int]:
    return {name: i for i, name in enumerate(sorted({n for r in rows for n in r}))}


def tag_values(tags, min_rank: int = MIN_TAG_RANK) -> dict[str, float]:
    """{tag name: rank / 100} for tags ranked at least `min_rank`."""
    out: dict[str, float] = {}
    for t in tags if tags is not None else []:
        if t["rank"] is not None and t["rank"] >= min_rank:
            out[t["name"]] = t["rank"] / 100
    return out


def group_matrices(df: pd.DataFrame) -> dict[str, sparse.csr_matrix]:
    """One L2-normalised matrix per feature group (all-zero rows where a show has none)."""
    genres = [{g: 1.0 for g in (gs if gs is not None else [])} for gs in df["genres"]]
    tags = [tag_values(t) for t in df["tags"]]
    studios = [{s: 1.0 for s in (ss if ss is not None else [])} for ss in df["studios"]]
    docs = [clean_description(d) for d in df["description"]]

    tfidf = TfidfVectorizer(
        stop_words="english", min_df=2, max_df=0.5, sublinear_tf=True, ngram_range=(1, 2), max_features=30000
    )
    try:
        description = tfidf.fit_transform(docs).astype(np.float32)
    except ValueError:  # empty vocabulary (tiny catalogues)
        description = sparse.csr_matrix((len(docs), 0), dtype=np.float32)

    return {
        "genres": normalize(_bag(genres, _vocab(genres))),
        "tags": normalize(_bag(tags, _vocab(tags))),
        "studios": normalize(_bag(studios, _vocab(studios))),
        "description": normalize(description),
    }


def combine(matrices: dict[str, sparse.csr_matrix], weights: dict[str, float] | None = None) -> sparse.csr_matrix:
    """Weighted concatenation, with rows scaled to unit length.

    Each group is scaled by sqrt(weight), so the dot product of two rows is the
    weighted average of the per-group cosine similarities (before the final
    renormalisation, which makes a show with fewer features still score 1 with itself).
    """
    weights = {**DEFAULT_WEIGHTS, **(weights or {})}
    total = sum(weights[g] for g in GROUPS)
    parts = [matrices[g] * np.sqrt(weights[g] / total) for g in GROUPS if weights[g] > 0 and matrices[g].shape[1] > 0]
    return normalize(sparse.hstack(parts, format="csr")).astype(np.float32)


def build_features(df: pd.DataFrame, weights: dict[str, float] | None = None) -> sparse.csr_matrix:
    return combine(group_matrices(df), weights)
