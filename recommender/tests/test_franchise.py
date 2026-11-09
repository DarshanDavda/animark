import pandas as pd

from rec.franchise import build_franchises


def edges(rows):
    return pd.DataFrame(rows, columns=["source", "target", "type", "target_format"])


def test_no_relations_means_every_show_is_alone():
    assert build_franchises([5, 3, 9], None) == {5: 5, 3: 3, 9: 9}


def test_components_are_named_by_their_smallest_catalogue_id():
    result = build_franchises([10, 20, 30, 40], edges([(30, 10, "PREQUEL", "TV"), (20, 30, "SEQUEL", "TV")]))
    assert result[10] == result[20] == result[30] == 10
    assert result[40] == 40


def test_a_show_outside_the_catalogue_can_bridge_two_shows():
    result = build_franchises([1, 2], edges([(1, 500, "SEQUEL", "TV"), (2, 500, "SIDE_STORY", "TV")]))
    assert result[1] == result[2] == 1


def test_only_franchise_link_types_group():
    rows = [(1, 2, t, "TV") for t in ("ADAPTATION", "CHARACTER", "OTHER", "SOURCE")]
    result = build_franchises([1, 2], edges(rows))
    assert result[1] != result[2]


def test_every_listed_link_type_groups():
    for t in ("SEQUEL", "PREQUEL", "PARENT", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY"):
        result = build_franchises([1, 2], edges([(1, 2, t, "TV")]))
        assert result[1] == result[2], t
