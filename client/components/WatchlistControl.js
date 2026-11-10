"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";
import ProgressBar from "@/components/ProgressBar";
import { userGet, userSend } from "@/lib/api";
import { STATUSES, watchStatusLabel } from "@/lib/watchlist";

const paperButton = "rounded-sm bg-paper px-4 py-2 font-bold text-ink disabled:opacity-60";

// The detail page's watchlist control. Logged out it sends you to log in and
// back here. Logged in it shows your status in the show's colour (--show is set
// by the page), a menu to change it, and episode progress while you're watching.
export default function WatchlistControl({ animeId, episodes, maxProgress, aired }) {
  const { user, loading, expire } = useAuth();
  const toast = useToast();
  const [entry, setEntry] = useState(undefined); // undefined = not loaded yet, null = not on the list
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    userGet(`/api/watchlist/${animeId}`)
      .then((d) => !cancelled && setEntry(d.entry))
      .catch((err) => !cancelled && expire(err));
    return () => {
      cancelled = true;
    };
  }, [userId, animeId, expire]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !wrapRef.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Runs a change, keeps the server's answer, and reports failures in plain words.
  async function run(action, successMessage) {
    setBusy(true);
    try {
      await action();
      if (successMessage) toast(successMessage);
    } catch (err) {
      expire(err);
      toast(
        err.status === 401
          ? "Your session has expired. Log in again."
          : err.status === 0
            ? "Couldn't reach the server. Check your connection and try again."
            : `Couldn't update your watchlist. ${err.message}.`,
      );
    } finally {
      setBusy(false);
    }
  }

  function chooseStatus(status) {
    setOpen(false);
    if (entry?.status === status) return;
    const adding = !entry;
    run(
      async () =>
        setEntry(
          adding
            ? await userSend("POST", "/api/watchlist", { animeId, status })
            : await userSend("PATCH", `/api/watchlist/${animeId}`, { status }),
        ),
      adding ? "Added to watchlist" : `Marked as ${watchStatusLabel(status).toLowerCase()}`,
    );
  }

  function remove() {
    setOpen(false);
    run(async () => {
      await userSend("DELETE", `/api/watchlist/${animeId}`);
      setEntry(null);
    }, "Removed");
  }

  function setProgress(value) {
    const max = maxProgress ?? 100000; // for a show still airing: the latest aired episode (the server enforces it too)
    const progress = Math.max(0, Math.min(max, Math.round(value)));
    if (Number.isNaN(progress) || progress === entry.progress) return;
    run(async () => setEntry(await userSend("PATCH", `/api/watchlist/${animeId}`, { progress })));
  }

  if (loading || (user && entry === undefined)) {
    return (
      <button type="button" disabled className={paperButton}>
        Add to watchlist
      </button>
    );
  }

  if (!user) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/anime/${animeId}`)}`} className={paperButton}>
        Add to watchlist
      </Link>
    );
  }

  return (
    <>
      <div ref={wrapRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="true"
          disabled={busy}
          className={
            entry
              ? "rounded-sm border-2 border-[var(--show)] px-4 py-[6px] font-bold text-paper disabled:opacity-60"
              : paperButton
          }
        >
          {entry ? (
            <>
              <span className="sr-only">Watchlist status: </span>
              {watchStatusLabel(entry.status)}
              <span className="ml-2 font-normal text-muted">Change</span>
            </>
          ) : (
            "Add to watchlist"
          )}
        </button>
        {open && (
          <ul className="absolute left-0 top-full z-20 mt-1 min-w-48 rounded-sm border border-tone bg-ink-raised py-1">
            {STATUSES.map((s) => (
              <li key={s.value}>
                <button
                  type="button"
                  onClick={() => chooseStatus(s.value)}
                  aria-current={entry?.status === s.value ? "true" : undefined}
                  className="flex w-full items-center gap-2 px-4 py-2 text-left hover:bg-ink"
                >
                  <span
                    aria-hidden="true"
                    className={`h-4 w-[3px] ${entry?.status === s.value ? "bg-[var(--show)]" : "bg-transparent"}`}
                  />
                  {s.label}
                  {entry?.status === s.value && <span className="sr-only"> (current)</span>}
                </button>
              </li>
            ))}
            {entry && (
              <li className="mt-1 border-t border-tone pt-1">
                <button type="button" onClick={remove} className="w-full px-4 py-2 pl-[calc(1rem+11px)] text-left text-muted hover:bg-ink hover:text-paper">
                  Remove
                </button>
              </li>
            )}
          </ul>
        )}
      </div>

      {entry?.status === "watching" && (
        <div className="basis-full">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="progress" className="text-muted">
              Episodes watched
            </label>
            <button
              type="button"
              aria-label="One episode fewer"
              disabled={busy || entry.progress <= 0}
              onClick={() => setProgress(entry.progress - 1)}
              className="size-8 rounded-sm border border-tone font-bold hover:border-paper disabled:opacity-40"
            >
              -
            </button>
            <input
              key={entry.progress}
              id="progress"
              type="number"
              inputMode="numeric"
              min={0}
              max={maxProgress ?? undefined}
              defaultValue={entry.progress}
              disabled={busy}
              onBlur={(e) => setProgress(e.target.valueAsNumber)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="h-8 w-16 rounded-sm border border-tone bg-ink-raised px-2 text-center"
            />
            <button
              type="button"
              aria-label="One episode more"
              disabled={busy || (maxProgress != null && entry.progress >= maxProgress)}
              onClick={() => setProgress(entry.progress + 1)}
              className="size-8 rounded-sm border border-tone font-bold hover:border-paper disabled:opacity-40"
            >
              +
            </button>
            {(aired != null || episodes) && <span className="text-muted">of {aired != null ? `${aired} aired` : episodes}</span>}
          </div>
          {(episodes || maxProgress) && <ProgressBar value={entry.progress} max={episodes || maxProgress} className="mt-2 max-w-xs" />}
        </div>
      )}
    </>
  );
}
