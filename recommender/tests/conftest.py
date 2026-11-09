import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from rec.model import Model  # noqa: E402


def show(i, title, genres, tags, studio, description, episodes=12):
    return {
        "id": i, "title_romaji": title, "title_english": None, "format": "TV", "year": 2020, "episodes": episodes,
        "score": 80, "popularity": 1000 * (20 - i), "genres": genres,
        "tags": [{"name": n, "rank": r} for n, r in tags], "studios": [studio] if studio else [], "description": description,
    }


ACTION = [("Psychic", 90), ("Super Power", 70)]
ROMANCE = [("School", 90), ("Love Triangle", 70)]
SPORTS = [("Football", 90), ("Team", 60)]


@pytest.fixture(scope="session")
def catalogue():
    """12 shows in three obvious groups: psychic action (1-4), school romance (5-8), sports (9-12)."""
    rows = []
    for i in range(1, 5):
        rows.append(show(i, f"Psychic Fighter {i}", ["Action", "Supernatural"], ACTION, "Bones",
                         "A boy with psychic powers fights evil spirits and hides his power from classmates."))
    for i in range(5, 9):
        rows.append(show(i, f"School Romance {i}", ["Romance", "Slice of Life"], ROMANCE, "Kyoto",
                         "Two classmates fall in love during a school festival and confess their feelings."))
    for i in range(9, 13):
        rows.append(show(i, f"Goal Rush {i}", ["Sports"], SPORTS, "Pierrot",
                         "A football team trains hard for the national tournament and a rival school match."))
    return pd.DataFrame(rows)


@pytest.fixture(scope="session")
def model(catalogue):
    return Model.build(catalogue, neighbours=5)
