"""Build the feature matrix and the top-50 neighbours from data/catalogue.parquet.

    python build_model.py [--weights genres=0.3,tags=0.3,studios=0.1,description=0.3]

Weights set how much each feature group counts toward similarity. They default
to rec/config.py, or to the FEATURE_WEIGHTS environment variable.
"""

from __future__ import annotations

import argparse
import time

import pandas as pd

from rec.config import CATALOGUE_PATH, RELATIONS_PATH, weights_from_env, parse_weights
from rec.model import Model


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--weights", help="e.g. genres=0.4,tags=0.3,studios=0.1,description=0.2")
    args = parser.parse_args()
    weights = parse_weights(args.weights) if args.weights else weights_from_env()

    if not CATALOGUE_PATH.exists():
        raise SystemExit(f"{CATALOGUE_PATH} not found. Run fetch_catalogue.py first.")
    df = pd.read_parquet(CATALOGUE_PATH)
    edges = pd.read_parquet(RELATIONS_PATH) if RELATIONS_PATH.exists() else None
    if edges is None:
        print("No relations.parquet (run fetch_relations.py): every show will count as its own franchise")
    print(f"Building features for {len(df)} shows with weights {weights}")
    start = time.time()
    model = Model.build(df, weights, edges=edges)
    model.save()
    print(
        f"Saved {model.X.shape[1]} features and {model.nb_idx.shape[1]} neighbours per show "
        f"({len(model.members)} franchises) in {time.time() - start:.1f}s"
    )


if __name__ == "__main__":
    main()
