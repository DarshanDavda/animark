# Recommender evaluation

Generated 2026-11-09 by `python evaluate.py --users 1000 --seed 7 --clusters 12`.

## Setup

- Catalogue: 5000 popular non-adult anime from AniList.
- 1000 synthetic users, each built from one of 12 genre clusters (k-means on genres): 10 completed and 2 watching shows from the cluster, 3 plan-to-watch from anywhere, 2 dropped from other clusters.
- One more completed show from the same cluster is held out. A hit means the held-out show is in the top N recommendations (never counting shows already on the list).
- Genre diversity is for the top 10: mean pairwise genre distance (1 minus Jaccard overlap, higher means more varied) and the average number of distinct genres.
- Seed 7. Hit rate@10 shows a 95% Wilson interval.

## Results

| Model | Hit rate@10 (95% interval) | Hit rate@20 | Hit rate@50 | Genre distance | Distinct genres |
|---|---|---|---|---|---|
| Random | 0.4% (0.2% to 1.0%) | 0.5% | 1.3% | 0.82 | 12.8 |
| Most popular | 0.9% (0.5% to 1.7%) | 1.7% | 3.2% | 0.66 | 10.9 |
| Genres only | 2.4% (1.6% to 3.5%) | 5.6% | 14.0% | 0.03 | 3.1 |
| Description only | 2.9% (2.0% to 4.1%) | 4.3% | 6.9% | 0.64 | 9.6 |
| Genres + tags | 3.7% (2.7% to 5.1%) | 7.0% | 16.4% | 0.16 | 4.1 |
| Genres + tags + studios | 4.2% (3.1% to 5.6%) | 6.3% | 16.9% | 0.21 | 4.6 |
| Full model (default weights) | 4.6% (3.5% to 6.1%) | 6.7% | 16.7% | 0.19 | 4.5 |

The full model's hit rate@10 is **4.6%**, about **5.1x** the most-popular baseline (0.9%) and far above random (0.4%).

## Caveats

- Absolute hit rates are low by design: a taste cluster holds hundreds of shows that would all be reasonable picks, and only one specific show is held out. Compare each row with the baselines rather than with 100%.
- The top 10 is fairly genre-homogeneous for the content models (genre distance well below random's), which is what a content-based model does. Adding a diversity re-ranking step is a possible next improvement.
- The profiles are synthetic and built from genre clusters, so models that use genres are favoured by construction, especially the genres-only row. Read the table as 'does the model recover a held-out show of the same taste', not as proof that real users would like the results.
- Held-out shows are sampled by popularity, which also helps the most-popular baseline.
- Sequels and spin-offs of watched shows can appear in the results (their descriptions and tags are near-identical). That is reasonable for 'similar', but it can inflate hits when a franchise has several entries in one cluster.
- There is no real watchlist data yet. Collaborative filtering from real users is a later step.
