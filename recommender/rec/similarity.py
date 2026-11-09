"""Cosine similarity and the precomputed nearest neighbours."""

from __future__ import annotations

import numpy as np
from scipy import sparse


def top_neighbours(X: sparse.csr_matrix, k: int, block: int = 1000) -> tuple[np.ndarray, np.ndarray]:
    """For every row of the (unit-length) matrix X, the k most similar other rows.

    Returns (indices, scores), both shaped (n, k), best first. Computed a block of
    rows at a time so the full n x n similarity matrix never sits in memory.
    """
    n = X.shape[0]
    k = min(k, n - 1)
    if k <= 0:
        return np.zeros((n, 0), dtype=np.int32), np.zeros((n, 0), dtype=np.float32)
    idx = np.zeros((n, k), dtype=np.int32)
    scores = np.zeros((n, k), dtype=np.float32)
    XT = X.T.tocsc()
    for start in range(0, n, block):
        stop = min(start + block, n)
        sims = (X[start:stop] @ XT).toarray()
        sims[np.arange(stop - start), np.arange(start, stop)] = -np.inf  # never your own neighbour
        part = np.argpartition(-sims, k - 1, axis=1)[:, :k]
        part_scores = np.take_along_axis(sims, part, axis=1)
        order = np.argsort(-part_scores, axis=1)
        idx[start:stop] = np.take_along_axis(part, order, axis=1)
        scores[start:stop] = np.take_along_axis(part_scores, order, axis=1)
    return idx, scores
