"""The FastAPI app: GET /similar/{id}, POST /recommend, POST /continue, GET /health."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field, model_validator

from .model import Model, WatchEntry

log = logging.getLogger("recommender")

Status = Literal["watching", "completed", "plan_to_watch", "dropped"]


class WatchlistItem(BaseModel):
    """One show the user has a relationship with: on their watchlist (status), rated, or both."""

    anilist_id: int = Field(gt=0)
    status: Status | None = None
    progress: int = Field(default=0, ge=0, le=100000)
    rating: int | None = Field(default=None, ge=1, le=10)

    @model_validator(mode="after")
    def needs_status_or_rating(self):
        if self.status is None and self.rating is None:
            raise ValueError("Give a status, a rating, or both")
        return self


class RecommendRequest(BaseModel):
    watchlist: list[WatchlistItem] = Field(max_length=2000)
    limit: int = Field(default=20, ge=1, le=50)
    mmr_lambda: float | None = Field(default=None, ge=0, le=1, description="1 = relevance only; lower = more variety")


class ContinueRequest(BaseModel):
    watchlist: list[WatchlistItem] = Field(max_length=2000)
    limit: int = Field(default=20, ge=1, le=50)


class ResultOut(BaseModel):
    anilist_id: int
    score: float
    reason: str


class TitleHit(BaseModel):
    anilist_id: int


class TitlesOut(BaseModel):
    results: list[TitleHit]


class ResultsOut(BaseModel):
    results: list[ResultOut]


def create_app(model: Model | None = None) -> FastAPI:
    """Build the app. Pass a model for tests; otherwise it loads the saved files at startup."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.model = model
        if model is None:
            try:
                app.state.model = Model.load()
                log.info("Loaded model for %d shows", len(app.state.model))
            except (FileNotFoundError, RuntimeError) as err:
                log.error("Model not loaded: %s. Run fetch_catalogue.py and build_model.py.", err)
        yield

    app = FastAPI(title="AniMark recommender", lifespan=lifespan)

    def current() -> Model:
        m = app.state.model
        if m is None:
            raise HTTPException(503, "The model isn't built yet. Run fetch_catalogue.py and build_model.py.")
        return m

    @app.get("/health")
    def health():
        m = app.state.model
        return {"status": "ok" if m else "no_model", "shows": len(m) if m else 0, "weights": m.meta.get("weights") if m else None}

    @app.get("/titles", response_model=TitlesOut)
    def titles(q: str = Query(min_length=2, max_length=100), limit: int = Query(24, ge=1, le=50)):
        """Shows whose titles start with the typed words. Backs the search page when AniList finds nothing."""
        return {"results": [{"anilist_id": i} for i in current().search_titles(q, limit)]}

    @app.get("/similar/{anilist_id}", response_model=ResultsOut)
    def similar(anilist_id: int, limit: int = Query(20, ge=1, le=50), mmr_lambda: float | None = Query(None, ge=0, le=1)):
        m = current()
        try:
            return {"results": [r.__dict__ for r in m.similar(anilist_id, limit, mmr_lambda)]}
        except KeyError:
            raise HTTPException(404, "This show isn't in the catalogue") from None

    @app.post("/recommend", response_model=ResultsOut)
    def recommend(body: RecommendRequest):
        m = current()
        entries = [WatchEntry(i.anilist_id, i.status, i.progress, i.rating) for i in body.watchlist]
        return {"results": [r.__dict__ for r in m.recommend(entries, body.limit, body.mmr_lambda)]}

    @app.post("/continue", response_model=ResultsOut)
    def continue_story(body: ContinueRequest):
        m = current()
        entries = [WatchEntry(i.anilist_id, i.status, i.progress, i.rating) for i in body.watchlist]
        return {"results": [r.__dict__ for r in m.continue_story(entries, body.limit)]}

    return app
