# Recommender

Content-based anime recommender (FastAPI, scikit-learn, pandas). It scores shows by
genres, weighted tags, studios and a TF-IDF of the description, and answers two questions:
"what is similar to this show" and "what should this user watch next".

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
python build_model.py            # features + top-50 neighbours, a few seconds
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
- `POST /recommend` with `{"watchlist": [{"anilist_id": 21507, "status": "completed", "progress": 12}], "limit": 20}`

Statuses: `completed` and `watching` count for a show, `plan_to_watch` a little, `dropped` against.
Shows already on the list are never returned.

## Test and evaluate

```
python -m pytest
python evaluate.py               # rewrites EVALUATION.md
```
