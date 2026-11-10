"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import Notice from "@/components/Notice";
import Screentone from "@/components/Screentone";
import { apiGet, userGet } from "@/lib/api";
import { readableAccent } from "@/lib/color";
import { displayTitle } from "@/lib/format";
import { watchStatusLabel } from "@/lib/watchlist";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WEEKS = 52;

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Today in the browser's timezone, as "YYYY-MM-DD". Null on the server, so nothing
// time-dependent is rendered until the browser knows what day it is.
const subscribeNever = () => () => {};
const todayKey = () => dateKey(new Date());
const noToday = () => null;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const weekdayShort = new Intl.DateTimeFormat("en", { weekday: "short" });
const dayLong = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" });
const dayShort = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

function Row({ entry, mine }) {
  const { anime } = entry;
  const title = displayTitle(anime.title);
  return (
    <li>
      <Link
        href={`/anime/${anime.id}`}
        style={{ "--show": readableAccent(anime.coverImage?.color) }}
        className="flex gap-3 rounded-[4px] hover:bg-ink-raised"
      >
        <Screentone className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-[4px]">
          {anime.coverImage?.large && (
            <Image src={anime.coverImage.large} alt={`Cover art for ${title}`} fill sizes="48px" className="object-cover" />
          )}
        </Screentone>
        <div className="min-w-0 py-0.5">
          <p className="line-clamp-2 font-medium leading-snug">{title}</p>
          <p className="text-sm text-muted">Episode {entry.episode}</p>
          {(mine || entry.official) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {mine && (
                <span className="border-l-[3px] border-[var(--show)] pl-2">
                  On your watchlist, {watchStatusLabel(mine).toLowerCase()}
                </span>
              )}
              {entry.official && <span className="text-muted">Free episodes</span>}
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}

// A weekly timetable: day tabs, then the day's episodes grouped by airing time (in the viewer's timezone).
export default function ScheduleView() {
  const { user } = useAuth();
  const today = useSyncExternalStore(subscribeNever, todayKey, noToday);
  const [offset, setOffset] = useState(0); // weeks from the current one
  const [picked, setPicked] = useState(null); // chosen day (0 = Monday), or null for the default
  const [loaded, setLoaded] = useState({}); // week key -> { entries } | { error }
  const [attempt, setAttempt] = useState(0);
  const [watch, setWatch] = useState({}); // anime id -> watchlist status
  const userId = user?.id;

  // Monday of the viewed week, in the browser's timezone.
  const weekStart = useMemo(() => {
    if (!today) return null;
    const t = fromKey(today);
    return addDays(t, -((t.getDay() + 6) % 7) + offset * 7);
  }, [today, offset]);
  const week = weekStart ? dateKey(weekStart) : null;

  useEffect(() => {
    if (!week) return;
    let cancelled = false;
    apiGet(`/api/schedule?week=${week}`)
      .then((d) => !cancelled && setLoaded((l) => ({ ...l, [week]: { entries: d.entries } })))
      .catch(() => !cancelled && setLoaded((l) => ({ ...l, [week]: { error: true } })));
    return () => {
      cancelled = true;
    };
  }, [week, attempt]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    userGet("/api/watchlist/ids")
      .then((list) => !cancelled && setWatch(Object.fromEntries(list.map((e) => [e.animeId, e.status]))))
      .catch(() => {}); // the marks are optional
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const result = week ? loaded[week] : undefined;

  // Seven lists of entries, one per local day of the viewed week. The server sends a window wide
  // enough for any timezone, so we pick out our own days here.
  const days = useMemo(() => {
    const out = Array.from({ length: 7 }, () => []);
    if (!weekStart || !result?.entries) return out;
    for (const e of result.entries) {
      const at = new Date(e.airingAt * 1000);
      const i = Math.round((startOfDay(at) - weekStart) / DAY_MS);
      if (i >= 0 && i < 7) out[i].push(e);
    }
    return out;
  }, [result, weekStart]);

  if (!weekStart) return <Screentone className="mt-6 h-72 rounded-[4px]" aria-busy="true" />;

  const todayIndex = Math.round((fromKey(today) - weekStart) / DAY_MS); // 0-6 when today is in this week
  const selected = picked ?? (todayIndex >= 0 && todayIndex <= 6 ? todayIndex : 0);
  const selectedDate = addDays(weekStart, selected);
  const weekEnd = addDays(weekStart, 6);

  // Entries of the chosen day grouped by airing time.
  const groups = [];
  for (const e of days[selected]) {
    const label = timeFormat.format(new Date(e.airingAt * 1000));
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.entries.push(e);
    else groups.push({ label, entries: [e] });
  }

  function go(next) {
    setOffset(next);
    setPicked(null);
  }

  function onTabKey(e) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (selected + step + 7) % 7;
    setPicked(next);
    document.getElementById(`day-tab-${next}`)?.focus();
  }

  const nav = "rounded-sm border border-tone px-3 py-1 font-bold hover:border-paper disabled:opacity-40";

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-xl font-bold">
          {dayShort.format(weekStart)} to {dayShort.format(weekEnd)}
        </h2>
        <div className="flex gap-2">
          <button type="button" className={nav} disabled={offset <= -MAX_WEEKS} onClick={() => go(offset - 1)}>
            Previous week
          </button>
          {offset !== 0 && (
            <button type="button" className={nav} onClick={() => go(0)}>
              This week
            </button>
          )}
          <button type="button" className={nav} disabled={offset >= MAX_WEEKS} onClick={() => go(offset + 1)}>
            Next week
          </button>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">Times are in your time zone, {Intl.DateTimeFormat().resolvedOptions().timeZone}.</p>

      <div role="tablist" aria-label="Day of the week" className="mt-4 grid grid-cols-7 border-b border-tone" onKeyDown={onTabKey}>
        {days.map((list, i) => {
          const date = addDays(weekStart, i);
          const active = i === selected;
          return (
            <button
              key={i}
              id={`day-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls="day-panel"
              tabIndex={active ? 0 : -1}
              onClick={() => setPicked(i)}
              className={`-mb-px flex flex-col items-center border-b-[3px] px-1 pb-2 pt-1 leading-tight ${
                active ? "border-paper text-paper" : "border-transparent text-muted hover:text-paper"
              }`}
            >
              <span className="text-sm">{weekdayShort.format(date)}</span>
              <span className="text-xl font-bold">{date.getDate()}</span>
              <span className="text-sm">{i === todayIndex ? "Today" : " "}</span>
              <span className="sr-only">{result?.entries ? `, ${list.length} episodes` : ""}</span>
            </button>
          );
        })}
      </div>

      <div id="day-panel" role="tabpanel" aria-labelledby={`day-tab-${selected}`} className="mt-5">
        <h3 className="mb-3 text-xl font-bold">{dayLong.format(selectedDate)}</h3>
        {!result && <Screentone className="h-72 rounded-[4px]" aria-busy="true" />}
        {result?.error && (
          <Notice>
            Couldn&apos;t load this week&apos;s schedule. Check your connection and{" "}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                setLoaded((l) => {
                  const { [week]: _gone, ...rest } = l;
                  return rest;
                });
                setAttempt((a) => a + 1);
              }}
            >
              try again
            </button>
            .
          </Notice>
        )}
        {result?.entries && groups.length === 0 && <Notice>No episodes are listed for this day.</Notice>}
        {groups.length > 0 && (
          <ol>
            {groups.map((g, gi) => (
              <li key={`${g.label}-${gi}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 border-t border-tone py-3 last:border-b">
                <p className="font-bold tabular-nums">{g.label}</p>
                <ul className="space-y-3">
                  {g.entries.map((e) => (
                    <Row key={`${e.anime.id}-${e.episode}`} entry={e} mine={userId ? watch[e.anime.id] : null} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
