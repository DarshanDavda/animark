import numpy as np
import pytest

from rec.config import parse_weights
from rec.features import build_features, clean_description, tag_values
from rec.model import Model, WatchEntry
from rec.similarity import top_neighbours


def ids(results):
    return [r.anilist_id for r in results]


def score(results, i):
    return next(r.score for r in results if r.anilist_id == i)


# ---- features and neighbours -------------------------------------------------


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


# ---- franchises --------------------------------------------------------------


def test_franchise_grouping(model):
    f = lambda i: model.franchise[model.row_of[i]]  # noqa: E731
    assert f(1) == f(2) and f(3) == f(4) and f(5) == f(6)
    assert len({f(1), f(3), f(5)}) == 3
    # ADAPTATION and CHARACTER links don't group
    assert f(10) != f(11) and f(9) != f(12)
    assert len(model.members) == 9


def test_main_entry_prefers_tv_over_movie(model):
    assert model.ids[model.rep[model.franchise[model.row_of[4]]]] == 3


# ---- similar -----------------------------------------------------------------


def test_similar_excludes_own_franchise_and_one_per_franchise(model):
    results = model.similar(1, limit=6)
    got = ids(results)
    assert 1 not in got and 2 not in got  # the show and its sequel
    franchises = [model.franchise[model.row_of[i]] for i in got]
    assert len(franchises) == len(set(franchises))
    assert 3 in got and 4 not in got  # {3, 4} appears once, as its TV entry


def test_similar_can_keep_the_franchise_when_asked(model):
    assert model.similar(1, limit=3, franchise=False)[0].anilist_id == 2


def test_similar_reason_is_short(model):
    assert model.similar(1, limit=1)[0].reason == "Similar to Psychic Fighter 1"


def test_similar_falls_back_when_neighbours_are_used_up(model):
    # only 5 neighbours are stored, but 8 other franchises exist
    assert len(model.similar(9, limit=8)) == 8


def test_similar_unknown_id_raises(model):
    with pytest.raises(KeyError):
        model.similar(999)


# ---- recommend ---------------------------------------------------------------


def test_recommend_excludes_every_franchise_on_the_list(model):
    entries = [WatchEntry(1, "completed", 12), WatchEntry(5, "plan_to_watch"), WatchEntry(9, "dropped", 1)]
    got = set(ids(model.recommend(entries, limit=11)))
    assert not got & {1, 2, 5, 6, 9}


def test_recommend_returns_one_show_per_franchise(model):
    got = ids(model.recommend([WatchEntry(9, "completed", 12)], limit=11))
    franchises = [model.franchise[model.row_of[i]] for i in got]
    assert len(franchises) == len(set(franchises))
    assert 4 not in got  # the movie is represented by its TV entry (3)


def test_recommend_follows_taste_with_a_short_reason(model):
    top = model.recommend([WatchEntry(5, "completed", 12), WatchEntry(7, "completed", 12)], limit=1, mmr_lambda=1.0)
    assert ids(top) == [8]
    assert top[0].reason in ("Because you liked School Romance 5", "Because you liked School Romance 7")


def test_mmr_lambda_trades_relevance_for_variety(model):
    liked = [WatchEntry(5, "completed", 12)]
    pure = ids(model.recommend(liked, limit=2, mmr_lambda=1.0))
    varied = ids(model.recommend(liked, limit=2, mmr_lambda=0.2))
    assert set(pure) == {7, 8}  # the other romance franchises
    assert varied[0] in {7, 8} and varied[1] not in {7, 8}  # the second pick moves away from the first


def test_dropped_pushes_away(model):
    liked = [WatchEntry(1, "completed", 12)]
    base = score(model.recommend(liked, limit=11), 7)
    with_drop = score(model.recommend(liked + [WatchEntry(5, "dropped", 1)], limit=11), 7)
    assert with_drop < base  # 7 resembles the dropped romance
    assert with_drop < 0


def test_plan_to_watch_counts_less_than_completed(model):
    plan = model.recommend([WatchEntry(1, "completed", 12), WatchEntry(5, "plan_to_watch")], limit=11)
    done = model.recommend([WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12)], limit=11)
    assert 0 < score(plan, 7) < score(done, 7)


def test_recommend_needs_something_liked(model):
    assert model.recommend([]) == []
    assert model.recommend([WatchEntry(1, "dropped", 1)]) == []
    assert model.recommend([WatchEntry(999, "completed", 12)]) == []


def test_progress_scales_watching_and_dropped(model):
    row = model.row_of[1]
    assert model.entry_weight(WatchEntry(1, "watching", 12), row) > model.entry_weight(WatchEntry(1, "watching", 1), row)
    assert model.entry_weight(WatchEntry(1, "dropped", 11), row) > model.entry_weight(WatchEntry(1, "dropped", 1), row)


# ---- title search ------------------------------------------------------------


def test_search_titles_matches_the_start_of_any_word(model):
    assert set(model.search_titles("psy")) == {1, 2, 3, 4}  # "Psychic Fighter N"
    assert set(model.search_titles("rom")) == {5, 6, 7, 8}  # "School Romance N"
    assert set(model.search_titles("fighter 2")) == {2}  # every word must match
    assert model.search_titles("zzz") == []
    assert model.search_titles("   ") == []


def test_search_titles_is_case_insensitive_and_ignores_punctuation(model):
    assert set(model.search_titles("GOAL ru")) == {9, 10, 11, 12}
    assert set(model.search_titles("school-romance")) == {5, 6, 7, 8}


def test_search_titles_does_not_match_the_middle_of_a_word(model):
    assert model.search_titles("ighter") == []
    assert model.search_titles("sych") == []


def test_search_titles_puts_titles_that_start_with_the_query_first_then_popularity(model):
    got = model.search_titles("school")
    assert got == [5, 6, 7, 8]  # all start with it; popularity falls as the id rises
    assert model.search_titles("school", limit=2) == [5, 6]


# ---- ratings feed the profile ------------------------------------------------


def weight(model, entry):
    return model.entry_weight(entry, model.row_of[entry.anilist_id])


def test_high_rating_boosts_the_weight(model):
    done = weight(model, WatchEntry(5, "completed", 12))
    assert done == 1.0
    assert weight(model, WatchEntry(5, "completed", 12, 8)) > done
    assert weight(model, WatchEntry(5, "completed", 12, 10)) > weight(model, WatchEntry(5, "completed", 12, 9)) > weight(model, WatchEntry(5, "completed", 12, 8))


def test_low_rating_makes_the_weight_negative_whatever_the_status(model):
    for status in ("completed", "watching", "plan_to_watch", "dropped"):
        for rating in (1, 2, 3, 4):
            assert weight(model, WatchEntry(5, status, 12, rating)) < 0
    assert weight(model, WatchEntry(5, "completed", 12, 1)) < weight(model, WatchEntry(5, "completed", 12, 4))


def test_middle_ratings_and_no_rating_keep_the_status_weight(model):
    for status, progress in [("completed", 12), ("watching", 3), ("plan_to_watch", 0), ("dropped", 1)]:
        plain = weight(model, WatchEntry(5, status, progress))
        assert weight(model, WatchEntry(5, status, progress, None)) == plain
        for rating in (5, 6, 7):
            assert weight(model, WatchEntry(5, status, progress, rating)) == plain


def test_high_rating_pulls_recommendations_towards_the_show(model):
    base = [WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12)]
    rated = [WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12, 10)]
    assert score(model.recommend(rated, limit=11), 7) > score(model.recommend(base, limit=11), 7)


def test_low_rating_pushes_recommendations_away_even_for_a_completed_show(model):
    base = [WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12)]
    rated = [WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12, 2)]
    assert score(model.recommend(rated, limit=11), 7) < score(model.recommend(base, limit=11), 7)
    assert score(model.recommend(rated, limit=11), 7) < 0


def test_rated_show_without_a_status_still_counts_and_is_not_recommended_back(model):
    got = model.recommend([WatchEntry(1, None, 0, 10)], limit=11)
    assert got and not set(ids(got)) & {1, 2}
    assert model.recommend([WatchEntry(1, None, 0, 2)]) == []  # a dislike alone gives nothing to learn from
    assert model.recommend([WatchEntry(1, None, 0, 6)]) == []  # a middling rating alone says nothing


def test_rated_only_shows_are_ignored_by_continue(model):
    assert model.continue_story([WatchEntry(1, None, 0, 10)]) == []


# ---- continue the story -------------------------------------------------------


def test_continue_suggests_the_sequel(model):
    results = model.continue_story([WatchEntry(1, "completed", 12)])
    assert [(r.anilist_id, r.reason) for r in results] == [(2, "Sequel to Psychic Fighter 1")]


def test_continue_skips_sequels_already_seen(model):
    assert model.continue_story([WatchEntry(1, "completed", 12), WatchEntry(2, "completed", 12)]) == []
    assert model.continue_story([WatchEntry(1, "completed", 12), WatchEntry(2, "dropped", 2)]) == []
    assert ids(model.continue_story([WatchEntry(1, "completed", 12), WatchEntry(2, "plan_to_watch")])) == [2]


def test_continue_puts_shows_in_progress_first_and_ignores_other_statuses(model):
    entries = [WatchEntry(1, "completed", 12), WatchEntry(5, "watching", 12), WatchEntry(7, "plan_to_watch"), WatchEntry(8, "dropped", 1)]
    assert ids(model.continue_story(entries)) == [6, 2]


def test_continue_waits_until_a_watching_show_is_nearly_finished(model):
    # 12 episodes: 80% is 9.6 and "within 2 of the end" is 10, so the cut is episode 10
    def sequel(progress):
        return ids(model.continue_story([WatchEntry(5, "watching", progress)]))

    assert sequel(0) == [] and sequel(3) == [] and sequel(9) == []
    assert sequel(10) == [6] and sequel(12) == [6]


def test_nearly_finished_uses_80_percent_or_the_last_two_episodes(model):
    long = model.df.copy()
    long.loc[long["id"] == 5, "episodes"] = 100
    m = Model.build(long, neighbours=5)
    assert m.nearly_finished(WatchEntry(5, "watching", 80)) and not m.nearly_finished(WatchEntry(5, "watching", 79))
    # a 2-episode margin never beats 80% on long shows, but it does on short ones
    short = model.df.copy()
    short.loc[short["id"] == 5, "episodes"] = 3
    assert Model.build(short, neighbours=5).nearly_finished(WatchEntry(5, "watching", 1))


def test_continue_unknown_episode_count_is_not_nearly_finished(model):
    unknown = model.df.copy()
    unknown.loc[unknown["id"] == 5, "episodes"] = None
    m = Model.build(unknown, neighbours=5)
    assert not m.nearly_finished(WatchEntry(5, "watching", 50))


def test_completed_shows_do_not_need_a_progress_check(model):
    assert ids(model.continue_story([WatchEntry(5, "completed", 0)])) == [6]


def test_continue_includes_sequels_outside_the_catalogue(model):
    assert ids(model.continue_story([WatchEntry(7, "completed", 12)])) == [99]


def test_continue_respects_limit(model):
    entries = [WatchEntry(1, "completed", 12), WatchEntry(5, "completed", 12)]
    assert len(model.continue_story(entries, limit=1)) == 1


# ---- saving ------------------------------------------------------------------


def test_save_and_load_roundtrip(catalogue, tmp_path, monkeypatch):
    import rec.model as m

    monkeypatch.setattr(m, "FEATURES_PATH", tmp_path / "f.npz")
    monkeypatch.setattr(m, "NEIGHBOURS_PATH", tmp_path / "n.npz")
    monkeypatch.setattr(m, "META_PATH", tmp_path / "m.json")
    monkeypatch.setattr(m, "CATALOGUE_PATH", tmp_path / "c.parquet")
    monkeypatch.setattr(m, "RELATIONS_PATH", tmp_path / "r.parquet")  # absent: every show is its own franchise
    catalogue.to_parquet(tmp_path / "c.parquet")
    built = Model.build(catalogue, neighbours=5)
    built.save()
    loaded = Model.load()
    assert ids(loaded.similar(1, 3)) == ids(built.similar(1, 3))
