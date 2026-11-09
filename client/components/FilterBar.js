"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const SEASONS = [["WINTER", "Winter"], ["SPRING", "Spring"], ["SUMMER", "Summer"], ["FALL", "Fall"]];
const FORMATS = [
  ["TV", "TV"], ["TV_SHORT", "TV short"], ["MOVIE", "Movie"], ["SPECIAL", "Special"],
  ["OVA", "OVA"], ["ONA", "ONA"], ["MUSIC", "Music"],
];
const STATUSES = [
  ["RELEASING", "Airing"], ["FINISHED", "Finished"], ["NOT_YET_RELEASED", "Not yet released"],
  ["CANCELLED", "Cancelled"], ["HIATUS", "On hiatus"],
];
const SORTS = [
  ["POPULARITY_DESC", "Popularity"], ["TRENDING_DESC", "Trending"],
  ["SCORE_DESC", "Score"], ["START_DATE_DESC", "Newest"],
];

const FILTER_KEYS = ["genre", "year", "season", "format", "status"];

const fieldClass =
  "w-full rounded-[4px] border border-tone bg-ink-raised px-3 py-2 text-paper focus-visible:border-accent";

function Select({ label, name, value, onChange, options }) {
  return (
    <label className="block text-sm text-muted">
      {label}
      <select
        name={name}
        value={value}
        onChange={(e) => onChange(name, e.target.value)}
        className={`${fieldClass} mt-1 text-base`}
      >
        <option value="">Any</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

// Filters live in the URL, so a search can be shared or reloaded. The search
// box is debounced; the selects apply straight away. Changing anything goes
// back to page 1.
export default function FilterBar({ genres = [] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const urlQ = params.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const lastPushed = useRef(urlQ);

  // Follow the URL when it changes from outside (back button, "Clear filters").
  useEffect(() => {
    if (urlQ !== lastPushed.current) {
      lastPushed.current = urlQ;
      setQ(urlQ);
    }
  }, [urlQ]);

  function update(changes) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  // Debounce typing.
  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed === urlQ.trim()) return;
    const t = setTimeout(() => {
      lastPushed.current = trimmed;
      update({ q: trimmed });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear + 2 - 1960 }, (_, i) => {
    const y = String(thisYear + 1 - i);
    return [y, y];
  });

  const hasFilters = urlQ || FILTER_KEYS.some((k) => params.get(k)) || params.get("sort");
  // Shown on the mobile "Filters" button. Counts the selects that are set
  // (including a non-default sort), not the search box, which is always visible.
  const activeCount = FILTER_KEYS.filter((k) => params.get(k)).length + (params.get("sort") ? 1 : 0);
  // Keep an active genre selectable even if the genre list didn't load.
  const activeGenre = params.get("genre");
  const genreOptions = (activeGenre && !genres.includes(activeGenre) ? [...genres, activeGenre] : genres).map((g) => [g, g]);
  // With a search term the default order is best match, otherwise popularity.
  const searching = urlQ.trim() !== "";
  const defaultSort = searching ? "" : "POPULARITY_DESC";
  const sortValue = params.get("sort") || defaultSort;
  const onSelect =(name, value) => update({ [name]: value });

  return (
    <form role="search" onSubmit={(e) => e.preventDefault()} className="space-y-4">
      <label className="block text-sm text-muted">
        Search by title
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={100}
          autoComplete="off"
          placeholder="Try Frieren or Cowboy Bebop"
          className={`${fieldClass} mt-1 text-base placeholder:text-muted`}
        />
      </label>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="filter-panel"
        className="text-sm text-paper underline underline-offset-4 sm:hidden"
      >
        {activeCount > 0 ? `Filters (${activeCount})` : "Filters"}
      </button>

      <div id="filter-panel" className={`${open ? "block" : "hidden"} space-y-4 sm:block`}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <Select label="Genre" name="genre" value={params.get("genre") ?? ""} onChange={onSelect} options={genreOptions} />
        <Select label="Year" name="year" value={params.get("year") ?? ""} onChange={onSelect} options={years} />
        <Select label="Season" name="season" value={params.get("season") ?? ""} onChange={onSelect} options={SEASONS} />
        <Select label="Format" name="format" value={params.get("format") ?? ""} onChange={onSelect} options={FORMATS} />
        <Select label="Status" name="status" value={params.get("status") ?? ""} onChange={onSelect} options={STATUSES} />
        <label className="block text-sm text-muted">
          Sort by
          <select
            value={sortValue}
            onChange={(e) => update({ sort: e.target.value === defaultSort ? "" : e.target.value })}
            className={`${fieldClass} mt-1 text-base`}
          >
            {(searching ? [["", "Best match"], ...SORTS] : SORTS).map(([v, text]) => (
              <option key={v} value={v}>
                {text}
              </option>
            ))}
          </select>
        </label>
      </div>

      {hasFilters && (
        <button
          type="button"
          onClick={() => router.replace(pathname, { scroll: false })}
          className="text-sm text-muted underline underline-offset-4 hover:text-paper"
        >
          Clear filters
        </button>
      )}
      </div>
    </form>
  );
}
