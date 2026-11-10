"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import AnimeCard from "@/components/AnimeCard";
import Notice from "@/components/Notice";
import ProgressBar from "@/components/ProgressBar";
import Screentone from "@/components/Screentone";
import { useToast } from "@/components/Toaster";
import { userGet, userSend } from "@/lib/api";
import { readableAccent } from "@/lib/color";
import { displayTitle } from "@/lib/format";
import { STATUSES, progressLabel } from "@/lib/watchlist";

const EMPTY_TAB = {
  watching: "You aren't watching anything right now.",
  plan_to_watch: "No shows are marked as plan to watch.",
  completed: "You haven't completed any shows yet.",
  dropped: "You haven't dropped any shows.",
};

function Progress({ entry }) {
  const episodes = entry.anime?.episodes;
  return (
    <div className="mt-1">
      <p className="text-sm text-muted" role="status">
        {progressLabel(entry.progress, episodes)}
      </p>
      {episodes ? <ProgressBar value={entry.progress} max={episodes} className="mt-1" /> : null}
    </div>
  );
}

const textButton = "text-sm text-paper underline underline-offset-4 hover:no-underline disabled:opacity-60";

// "+1 episode" under a card in the Watching tab. It updates the entry in place and stops at the
// show's episode count; reaching the last episode asks whether to mark the show completed.
function EpisodeStepper({ entry, onChange }) {
  const { expire } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const episodes = entry.anime?.episodes ?? null;
  const atEnd = episodes !== null && entry.progress >= episodes;

  async function patch(body, afterMessage) {
    setBusy(true);
    try {
      onChange(await userSend("PATCH", `/api/watchlist/${entry.animeId}`, body));
      if (afterMessage) toast(afterMessage);
      return true;
    } catch (err) {
      expire(err);
      toast(
        err.status === 401
          ? "Your session has expired. Log in again."
          : err.status === 0
            ? "Couldn't reach the server. Check your connection and try again."
            : `Couldn't update your watchlist. ${err.message}`,
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addEpisode() {
    if (atEnd) return;
    const ok = await patch({ progress: entry.progress + 1 });
    if (ok && episodes !== null && entry.progress + 1 >= episodes) setAsking(true);
  }

  async function complete() {
    if (await patch({ status: "completed" }, "Marked as completed")) setAsking(false);
  }

  if (asking) {
    return (
      <div className="mt-1 text-sm">
        <p>That was the last episode. Mark it as completed?</p>
        <p className="mt-1 flex gap-4">
          <button type="button" onClick={complete} disabled={busy} className={textButton}>
            Mark as completed
          </button>
          <button type="button" onClick={() => setAsking(false)} disabled={busy} className="text-muted underline underline-offset-4 hover:text-paper">
            Not yet
          </button>
        </p>
      </div>
    );
  }
  if (atEnd) {
    return (
      <p className="mt-1">
        <button type="button" onClick={complete} disabled={busy} className={textButton}>
          Mark as completed
        </button>
      </p>
    );
  }
  return (
    <p className="mt-1">
      <button type="button" onClick={addEpisode} disabled={busy} className={textButton}>
        +1 episode
        <span className="sr-only"> for {entry.anime ? displayTitle(entry.anime.title) : `show ${entry.animeId}`}</span>
      </button>
    </p>
  );
}

function Entry({ entry, onChange }) {
  // Only the Watching tab has the stepper.
  const stepper = entry.status === "watching" ? <EpisodeStepper entry={entry} onChange={onChange} /> : null;
  const footer = <Progress entry={entry} />;
  // AniList was unreachable when this list loaded: still link to the show.
  if (!entry.anime) {
    return (
      <>
        <Link href={`/anime/${entry.animeId}`} className="block w-full">
          <Screentone className="aspect-[2/3] rounded-[4px]" />
          <p className="mt-1 text-base font-medium">Show {entry.animeId}</p>
          {footer}
        </Link>
        {stepper}
      </>
    );
  }
  return (
    <>
      <AnimeCard anime={entry.anime} className="w-full" footer={footer} />
      {stepper}
    </>
  );
}

export default function ProfileView() {
  const { user, loading, expire } = useAuth();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState("watching");
  const userId = user?.id;

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=%2Fprofile");
  }, [loading, user, router]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    userGet("/api/watchlist")
      .then((d) => !cancelled && setData(d))
      .catch((err) => {
        if (cancelled) return;
        expire(err);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, expire]);

  if (loading || !user) return <Screentone className="mx-auto mt-10 h-72 max-w-6xl" aria-busy="true" />;

  // Keeps the server's answer for one entry (its anime details stay as loaded).
  function updateEntry(animeId, updated) {
    setData((d) => ({ ...d, entries: d.entries.map((e) => (e.animeId === animeId ? { ...e, ...updated } : e)) }));
  }

  const entries = data?.entries ?? [];
  const counts = Object.fromEntries(STATUSES.map((s) => [s.value, entries.filter((e) => e.status === s.value).length]));
  const shown = entries.filter((e) => e.status === tab);

  function onTabKey(e) {
    const i = STATUSES.findIndex((s) => s.value === tab);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = STATUSES[(i + step + STATUSES.length) % STATUSES.length].value;
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-[28px] sm:text-[40px]">{user.name}</h1>
      <p className="mt-1 text-muted">{user.email}</p>

      <h2 className="mb-3 mt-8 text-xl font-bold">Watchlist</h2>

      {failed ? (
        <Notice>Couldn&apos;t load your watchlist. Check your connection and try again.</Notice>
      ) : !data ? (
        <Screentone className="h-72 rounded-[4px]" aria-busy="true" />
      ) : entries.length === 0 ? (
        <>
          <Notice>Your watchlist is empty. Search for a show to start one.</Notice>
          <p className="mt-4 text-center">
            <Link href="/search" className="text-paper underline underline-offset-4">
              Search shows
            </Link>
          </p>
        </>
      ) : (
        <>
          {data.animeUnavailable && (
            <p className="mb-4 text-muted">
              Couldn&apos;t load show details from AniList, so titles are missing. Refresh the page to try again.
            </p>
          )}
          <div role="tablist" aria-label="Watchlist status" onKeyDown={onTabKey} className="mb-6 flex flex-wrap gap-x-6 gap-y-2 border-b border-tone">
            {STATUSES.map((s) => (
              <button
                key={s.value}
                id={`tab-${s.value}`}
                role="tab"
                type="button"
                aria-selected={tab === s.value}
                aria-controls="watchlist-panel"
                tabIndex={tab === s.value ? 0 : -1}
                onClick={() => setTab(s.value)}
                className={`-mb-px border-b-[3px] pb-2 font-bold ${
                  tab === s.value ? "border-paper text-paper" : "border-transparent text-muted hover:text-paper"
                }`}
              >
                {s.label} <span className="font-normal text-muted">{counts[s.value]}</span>
              </button>
            ))}
          </div>

          <div id="watchlist-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {shown.length === 0 ? (
              <Notice>{EMPTY_TAB[tab]}</Notice>
            ) : (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {shown.map((e) => (
                  <li key={e.animeId} style={{ "--show": readableAccent(e.anime?.coverImage?.color) }}>
                    <Entry entry={e} onChange={(u) => updateEntry(e.animeId, u)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
