# Recommender

Content-based anime recommender (FastAPI, scikit-learn, pandas). It scores shows by
genres, weighted tags, studios and a TF-IDF of the description, and answers two questions:
"what is similar to this show", "what should this user watch next" and "which sequel should they watch now".

Shows are grouped into franchises (connected components over SEQUEL, PREQUEL, PARENT, SIDE_STORY,
SPIN_OFF, ALTERNATIVE and SUMMARY links). Results never include the show's own franchise (similar)
or any franchise already on the user's list (recommend), have at most one show per franchise
(its main TV entry), and are re-ranked with MMR for variety.

## Set up (once)

```
cd recommender
py -3.13 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Build the data (once, then whenever you want a fresh catalogue)

```
python fetch_catalogue.py        # about 5,000 shows from AniList, ~5 min, resumable
python fetch_relations.py        # sequels, prequels, side stories... for franchise grouping, ~5 min, resumable
python build_model.py            # features, top-50 neighbours and franchises, a few seconds
```

Both write to `data/` (git-ignored). Change how much each feature group counts with
`python build_model.py --weights genres=0.4,tags=0.3,studios=0.1,description=0.2` or the
`FEATURE_WEIGHTS` environment variable.

## Run

```
uvicorn main:app --reload --port 8000
```

- `GET /health`
- `GET /similar/{anilist_id}?limit=20`
- `POST /continue` with the same watchlist body: the next sequel to watch for each completed show, and for a watching show once it is at 80% of its episodes or within 2 episodes of the end ("Sequel to Naruto")
- `POST /recommend` with `{"watchlist": [{"anilist_id": 21507, "status": "completed", "progress": 12}], "limit": 20}`

`/similar` and `/recommend` take an optional `mmr_lambda` (0 to 1; 1 = relevance only, lower = more variety).
The default is 0.5; change it for the whole service with the `MMR_LAMBDA` environment variable.

Statuses: `completed` and `watching` count for a show, `plan_to_watch` a little, `dropped` against.
Shows already on the list are never returned.

## Test and evaluate

```
python -m pytest
python evaluate.py               # rewrites EVALUATION.md
```
