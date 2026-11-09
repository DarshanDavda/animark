"""Group shows into franchises from AniList relation links."""

from __future__ import annotations

import pandas as pd

# Link types that mean "same story world". ADAPTATION (manga), CHARACTER and OTHER are left out.
FRANCHISE_TYPES = frozenset({"SEQUEL", "PREQUEL", "PARENT", "SIDE_STORY", "SPIN_OFF", "ALTERNATIVE", "SUMMARY"})


def build_franchises(ids, edges: pd.DataFrame | None) -> dict[int, int]:
    """{anilist id: franchise id} for every id, using connected components over franchise links.

    The franchise id is the smallest catalogue id in the component. A show AniList links to
    that isn't in the catalogue still joins components (two shows that are both sequels of
    the same unpopular show end up in one franchise). With no relations, every show is alone.
    """
    parent: dict[int, int] = {int(i): int(i) for i in ids}

    def find(x: int) -> int:
        parent.setdefault(x, x)
        root = x
        while parent[root] != root:
            root = parent[root]
        while parent[x] != root:  # path compression
            parent[x], x = root, parent[x]
        return root

    if edges is not None and len(edges):
        linked = edges[edges["type"].isin(FRANCHISE_TYPES)]
        for s, t in zip(linked["source"], linked["target"]):
            a, b = find(int(s)), find(int(t))
            if a != b:
                parent[max(a, b)] = min(a, b)

    smallest: dict[int, int] = {}
    for i in sorted(int(i) for i in ids):
        smallest.setdefault(find(i), i)
    return {int(i): smallest[find(int(i))] for i in ids}
