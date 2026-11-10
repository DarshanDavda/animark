import pytest
from fastapi.testclient import TestClient

from rec.api import create_app


@pytest.fixture
def client(model):
    with TestClient(create_app(model)) as c:
        yield c


def test_health(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["shows"] == 12


def test_similar(client):
    res = client.get("/similar/1?limit=3")
    assert res.status_code == 200
    results = res.json()["results"]
    assert len(results) == 3 and {"anilist_id", "score", "reason"} <= set(results[0])


def test_similar_unknown_show_is_404(client):
    assert client.get("/similar/424242").status_code == 404


def test_similar_limit_is_validated(client):
    assert client.get("/similar/1?limit=0").status_code == 422
    assert client.get("/similar/1?limit=51").status_code == 422


def test_recommend(client):
    body = {"watchlist": [{"anilist_id": 1, "status": "completed", "progress": 12}], "limit": 2}
    res = client.post("/recommend", json=body)
    assert res.status_code == 200
    ids = [r["anilist_id"] for r in res.json()["results"]]
    assert len(ids) == 2 and 1 not in ids


def test_recommend_validates_input(client):
    assert client.post("/recommend", json={"watchlist": [{"anilist_id": 1, "status": "nope"}]}).status_code == 422
    assert client.post("/recommend", json={"watchlist": [], "limit": 500}).status_code == 422
    assert client.post("/recommend", json={}).status_code == 422


def test_recommend_empty_watchlist_returns_empty(client):
    assert client.post("/recommend", json={"watchlist": []}).json() == {"results": []}


def test_no_model_gives_503(monkeypatch):
    def missing():
        raise FileNotFoundError("no catalogue")

    monkeypatch.setattr("rec.api.Model.load", missing)  # as if the model files hadn't been built
    with TestClient(create_app(None)) as c:
        assert c.get("/similar/1").status_code == 503
        assert c.get("/health").json()["status"] == "no_model"


def test_continue(client):
    body = {"watchlist": [{"anilist_id": 1, "status": "completed", "progress": 12}]}
    res = client.post("/continue", json=body)
    assert res.status_code == 200
    assert res.json()["results"] == [{"anilist_id": 2, "score": 1.0, "reason": "Sequel to Psychic Fighter 1"}]


def test_continue_validates_input(client):
    assert client.post("/continue", json={"watchlist": [{"anilist_id": 1, "status": "x"}]}).status_code == 422
    assert client.post("/continue", json={}).status_code == 422


def test_similar_leaves_out_the_shows_own_franchise(client):
    got = [r["anilist_id"] for r in client.get("/similar/1?limit=8").json()["results"]]
    assert 2 not in got and 1 not in got


def test_mmr_lambda_is_validated(client):
    assert client.get("/similar/1?mmr_lambda=1.5").status_code == 422
    assert client.post("/recommend", json={"watchlist": [], "mmr_lambda": -0.1}).status_code == 422
    assert client.get("/similar/1?mmr_lambda=0.5").status_code == 200


def test_ratings_are_accepted_with_or_without_a_status(client):
    ok = {"watchlist": [{"anilist_id": 1, "rating": 9}, {"anilist_id": 5, "status": "completed", "progress": 12, "rating": 3}]}
    assert client.post("/recommend", json=ok).status_code == 200
    assert client.post("/continue", json=ok).status_code == 200


def test_rating_must_be_1_to_10_and_an_item_needs_something(client):
    for rating in (0, 11, 5.5):
        assert client.post("/recommend", json={"watchlist": [{"anilist_id": 1, "rating": rating}]}).status_code == 422
    assert client.post("/recommend", json={"watchlist": [{"anilist_id": 1}]}).status_code == 422


def test_rating_changes_the_recommendations(client):
    def top_score(watchlist):
        results = client.post("/recommend", json={"watchlist": watchlist, "limit": 11, "mmr_lambda": 1}).json()["results"]
        return next(r["score"] for r in results if r["anilist_id"] == 7)

    liked = {"anilist_id": 1, "status": "completed", "progress": 12}
    plain = top_score([liked, {"anilist_id": 5, "status": "completed", "progress": 12}])
    loved = top_score([liked, {"anilist_id": 5, "status": "completed", "progress": 12, "rating": 10}])
    hated = top_score([liked, {"anilist_id": 5, "status": "completed", "progress": 12, "rating": 1}])
    assert hated < plain < loved


def test_titles_search(client):
    res = client.get("/titles", params={"q": "rom", "limit": 2})
    assert res.status_code == 200
    assert [r["anilist_id"] for r in res.json()["results"]] == [5, 6]
    assert client.get("/titles", params={"q": "zzzz"}).json() == {"results": []}


def test_titles_search_validates_input(client):
    assert client.get("/titles").status_code == 422
    assert client.get("/titles", params={"q": "a"}).status_code == 422
    assert client.get("/titles", params={"q": "ab", "limit": 51}).status_code == 422
