"""Paths and tunable settings for the recommender."""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
CATALOGUE_PATH = DATA_DIR / "catalogue.parquet"
FEATURES_PATH = DATA_DIR / "features.npz"
NEIGHBOURS_PATH = DATA_DIR / "neighbours.npz"
META_PATH = DATA_DIR / "model.json"
RELATIONS_PATH = DATA_DIR / "relations.parquet"

GROUPS = ("genres", "tags", "studios", "description")

# Share of the similarity score each feature group contributes (normalised to sum to 1).
DEFAULT_WEIGHTS = {"genres": 0.30, "tags": 0.30, "studios": 0.10, "description": 0.30}

NEIGHBOURS = 50  # top neighbours precomputed per show
POOL = 200  # candidate shows considered before franchise grouping and re-ranking

# MMR re-ranking: 1.0 = relevance only, lower = more variety. Override with MMR_LAMBDA.
DEFAULT_MMR_LAMBDA = 0.5
MIN_TAG_RANK = 20  # AniList tag ranks are percentages; weaker tags are noise

# How much each watchlist status moves the user profile. "watching" and
# "dropped" are scaled by progress (see model.entry_weight).
STATUS_WEIGHTS = {"completed": 1.0, "watching": 0.8, "plan_to_watch": 0.2, "dropped": -0.8}

# A rating is the user saying outright how they felt, so it replaces the status weight when it's clear:
# 8-10 pulls harder than "completed", 1-4 pushes away. 5-7 says little, so the status weight stays.
RATING_WEIGHTS = {10: 1.6, 9: 1.4, 8: 1.2, 4: -0.6, 3: -0.8, 2: -1.0, 1: -1.2}


def parse_weights(text: str | None) -> dict[str, float]:
    """Parse "genres=0.3,tags=0.3,studios=0.1,description=0.3" over the defaults."""
    weights = dict(DEFAULT_WEIGHTS)
    if text:
        for part in text.split(","):
            name, _, value = part.partition("=")
            name = name.strip()
            if name not in GROUPS:
                raise ValueError(f"Unknown feature group '{name}'. Choose from: {', '.join(GROUPS)}")
            weights[name] = float(value)
    if any(w < 0 for w in weights.values()) or sum(weights.values()) <= 0:
        raise ValueError("Feature weights must be non-negative and not all zero")
    return weights


def weights_from_env() -> dict[str, float]:
    return parse_weights(os.environ.get("FEATURE_WEIGHTS"))


def mmr_lambda_from_env() -> float:
    value = float(os.environ.get("MMR_LAMBDA", DEFAULT_MMR_LAMBDA))
    if not 0.0 <= value <= 1.0:
        raise ValueError("MMR_LAMBDA must be between 0 and 1")
    return value
