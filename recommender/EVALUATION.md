# Recommender evaluation

Generated 2026-11-09 by `python evaluate.py --users 1000 --seed 7 --clusters 12`.

## Setup

- Catalogue: 5000 popular non-adult anime from AniList, grouped into 2831 franchises (connected components over SEQUEL, PREQUEL, PARENT, SIDE_STORY, SPIN_OFF, ALTERNATIVE and SUMMARY links; the largest has 48 entries).
- 1000 synthetic users, each built from one of 12 genre clusters (k-means on genres): 10 completed and 2 watching shows from the cluster, 3 plan-to-watch from anywhere, 2 dropped from other clusters.
- One more completed show from the same cluster is held out, and nothing from its franchise is on the watchlist.
- **Hit rate@10 (franchise)**: the held-out show's franchise is among the top 10. This is the headline number because, after grouping, a franchise is represented by its main TV entry. **Exact show** counts only the held-out entry itself.
- Genre distance is the mean pairwise genre distance (1 minus Jaccard overlap, higher is more varied) within the top 10, with the average number of distinct genres. Distinct franchises is how many different franchises the 10 results come from.
- Seed 7. Intervals are 95% Wilson intervals.

## Before and after franchise grouping and MMR

| Model | Hit rate@10, franchise (95% interval) | Hit rate@10, exact show | Genre distance | Distinct genres | Distinct franchises |
|---|---|---|---|---|---|
| Before: no franchise handling, no MMR | 5.1% (3.9% to 6.6%) | 2.7% | 0.19 | 4.4 | 6.9 |
| Franchise grouping only | 9.9% (8.2% to 11.9%) | 3.9% | 0.26 | 5.5 | 10.0 |
| Franchise grouping + MMR (lambda 0.5), after | 10.5% (8.7% to 12.6%) | 4.1% | 0.32 | 6.5 | 10.0 |

Franchise-level hit rate@10 goes from **5.1%** to **10.5%**, genre distance from **0.19** to **0.32**, and the top 10 now comes from **10.0** different franchises instead of 6.9.

### MMR lambda

Lambda 1.0 is pure relevance; lower values trade relevance for variety. The default is 0.5, set with the `MMR_LAMBDA` environment variable or per request.

| Model | Hit rate@10, franchise (95% interval) | Hit rate@10, exact show | Genre distance | Distinct genres | Distinct franchises |
|---|---|---|---|---|---|
| Lambda 1.0 (no MMR) | 9.9% (8.2% to 11.9%) | 3.9% | 0.26 | 5.5 | 10.0 |
| Lambda 0.9 | 9.9% (8.2% to 11.9%) | 4.0% | 0.26 | 5.6 | 10.0 |
| Lambda 0.7 | 9.7% (8.0% to 11.7%) | 3.5% | 0.28 | 5.8 | 10.0 |
| Lambda 0.5 (default) | 10.5% (8.7% to 12.6%) | 4.1% | 0.32 | 6.5 | 10.0 |
| Lambda 0.3 | 11.3% (9.5% to 13.4%) | 4.0% | 0.44 | 8.2 | 10.0 |

**Why 0.5.** In this simulation, lower lambda scored best (lambda 0.3 has the highest hit rate and genre distance), but that is partly an artifact: every synthetic user likes a whole genre cluster, so spreading the picks across it helps by construction. Real users have narrower tastes, and a low lambda would push less relevant shows into their top 10. A middle value (0.5) was chosen over the best simulated one: it still adds visible variety (genre distance 0.26 to 0.32) without leaning on the simulation's bias. Revisit it when there is real watchlist data.

## Baselines and feature groups

| Model | Hit rate@10, franchise (95% interval) | Hit rate@10, exact show | Genre distance | Distinct genres | Distinct franchises |
|---|---|---|---|---|---|
| Random | 1.0% (0.5% to 1.8%) | 0.1% | 0.82 | 12.8 | 10.0 |
| Most popular | 3.5% (2.5% to 4.8%) | 1.0% | 0.66 | 11.0 | 9.0 |
| Genres only (franchise grouping + MMR 0.5) | 10.2% (8.5% to 12.2%) | 2.7% | 0.52 | 9.6 | 10.0 |
| Description only (franchise grouping + MMR 0.5) | 2.7% (1.9% to 3.9%) | 0.6% | 0.74 | 11.0 | 10.0 |
| Genres + tags (franchise grouping + MMR 0.5) | 10.1% (8.4% to 12.1%) | 3.5% | 0.36 | 7.2 | 10.0 |
| Genres + tags + studios (franchise grouping + MMR 0.5) | 10.2% (8.5% to 12.2%) | 3.6% | 0.38 | 7.2 | 10.0 |
| All four groups (default weights) (franchise grouping + MMR 0.5) | 10.5% (8.7% to 12.6%) | 4.1% | 0.32 | 6.5 | 10.0 |

The default model's franchise-level hit rate@10 is **10.5%**, about **3.0x** the most-popular baseline (3.5%) and far above random (1.0%).

## Notes and caveats

- **Earlier numbers are not comparable.** The first version of this report (4.6% hit rate@10 for the full model) counted the exact show and allowed the held-out show's sequels to sit on the watchlist, which made it easy to find. This report removes that leak, so its 'before' row is lower than the old figure.
- Absolute hit rates are low by design: a taste cluster holds hundreds of equally reasonable shows and only one is held out. Compare each row with the baselines rather than with 100%.
- The profiles are synthetic and built from genre clusters, so models that use genres are favoured by construction, especially the genres-only row. Read the table as 'does the model recover a held-out show of the same taste', not as proof that real users would like the results.
- Held-out shows are sampled by popularity, which also helps the most-popular baseline.
- Most of the improvement comes from franchise grouping: the old top 10 spent slots on several entries of one franchise. MMR at the default lambda of 0.5 changes the hit rate by less than the interval width while raising genre distance. Lower lambda raised both further here, which says as much about the simulated users as about the model (see 'Why' above), so lambda is configurable.
- The most-popular baseline is not grouped by franchise (it shows 9.0 distinct franchises).
- There is no real watchlist data yet. Collaborative filtering from real users is a later step.
