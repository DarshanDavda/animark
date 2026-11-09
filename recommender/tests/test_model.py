import numpy as np
import pytest

from rec.config import parse_weights
from rec.features import build_features, clean_description, tag_values
from rec.model import Model, WatchEntry
from rec.similarity import top_neighbours


def test_clean_description_strips_html_credits_and_notes():
    raw = "A <b>boy</b> &amp; his dog.<br> (Source: Crunchyroll)\nNote: Includes a bonus episode."
    assert clean_description(raw) == "a boy & his dog."


def test_tag_values_weight_by_rank_and_drop_weak_tags():
    assert tag_values([{"name": "A", "rank": 80}, {"name": "B", "rank": 10}]) == {"A": 0.8}


def test_features_are_unit_length(catalogue):
    X = build_features(catalogue)
    norms = np.sqrt(X.multiply(X).sum(axis=1)).A1
    assert np.allclose(norms, 1.0, atol=1e-5)


def test_weights_change_the_features(catalogue):
    genres_only = build_features(catalogue, {"genres": 1, "tags": 0, "studios": 0, "description": 0})
    assert genres_only.shape[1] == len({g for gs in catalogue["genres"] for g in gs})


def test_parse_weights_validates():
    assert parse_weights("genres=1")["genres"] == 1.0
    with pytest.raises(ValueError):
        parse_weights("colour=1")
    with pytest.raises(ValueError):
        parse_weights("genres=-1")


def test_neighbours_exclude_self_and_are_sorted(model):
    idx, scores = model.nb_idx, model.nb_scores
    assert idx.shape == (12, 5)
    for row in range(12):
        assert row not in idx[row]
        assert list(scores[row]) == sorted(scores[row], reverse=True)


def test_top_neighbours_caps_k_to_catalogue_size(model):
    idx, _ = top_neighbours(model.X, 50)
    assert idx.shape == (12, 11)


def test_similar_returns_the_same_cluster_first(model):
    results = model.similar(1, limit=3)
    assert {r.anilist_id for r in results} == {2, 3, 4}
    assert all(r.anilist_id != 1 for r in results)


def test_similar_reason_names_source_and_shared_features(model):
    reason = model.similar(1, limit=1)[0].reason
    assert reason == "Similar to Psychic Fighter 1: Action, Supernatural, Studio Bones"


def test_similar_unknown_id_raises(model):
    with pytest.raises(KeyError):
        model.similar(999)


def test_recommend_excludes_everything_on_the_list(model):
    entries = [WatchEntry(1, "completed", 12), WatchEntry(2, "plan_to_watch"), WatchEntry(9, "dropped", 1)]
    ids = {r.anilist_id for r in model.recommend(entries, limit=11)}
    assert not ids & {1, 2, 9}


def test_recommend_follows_taste(model):
    top = model.recommend([WatchEntry(1, "completed", 12), WatchEntry(2, "completed", 12)], limit=2)
    assert {r.anilist_id for r in top} == {3, 4}
    assert top[0].reason.startswith("Similar to Psychic Fighter")


def test_dropped_pushes_away(model):
    liked = [WatchEntry(1, "completed", 12)]
    base = {r.anilist_id: r.score for r in model.recommend(liked, limit=11)}
    with_drop = {r.anilist_id: r.score for r in model.recommend(liked + [WatchEntry(5, "dropped", 1)], limit=11)}
    assert with_drop[6] < base[6]  # 6 resembles the dropped romance, so it scores lower
    assert with_drop[6] < 0  # and ends up pushed away rather than just unmatched


def test_plan_to_watch_counts_less_than_completed(model):
    plan = model.recommend([WatchEntry(1, "completed", 12), WatchEntry(5, "plan_to_watch")], limit=11)
    done = model.recommend([WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12)], limit=11)
    score = lambda res, i: next(r.score for r in res if r.anilist_id == i)
    assert 0 < score(plan, 6) < score(done, 6)


def test_recommend_needs_something_liked(model):
    assert model.recommend([]) == []
    assert model.recommend([WatchEntry(1, "dropped", 1)]) == []
    assert model.recommend([WatchEntry(999, "completed", 12)]) == []


def test_progress_scales_watching_and_dropped(model):
    row = model.row_of[1]
    assert model.entry_weight(WatchEntry(1, "watching", 12), row) > model.entry_weight(WatchEntry(1, "watching", 1), row)
    assert model.entry_weight(WatchEntry(1, "dropped", 11), row) > model.entry_weight(WatchEntry(1, "dropped", 1), row)


def test_save_and_load_roundtrip(catalogue, tmp_path, monkeypatch):
    import rec.model as m

    monkeypatch.setattr(m, "FEATURES_PATH", tmp_path / "f.npz")
    monkeypatch.setattr(m, "NEIGHBOURS_PATH", tmp_path / "n.npz")
    monkeypatch.setattr(m, "META_PATH", tmp_path / "m.json")
    monkeypatch.setattr(m, "CATALOGUE_PATH", tmp_path / "c.parquet")
    catalogue.to_parquet(tmp_path / "c.parquet")
    built = Model.build(catalogue, neighbours=5)
    built.save()
    loaded = Model.load()
    assert [r.anilist_id for r in loaded.similar(1, 3)] == [r.anilist_id for r in built.similar(1, 3)]
