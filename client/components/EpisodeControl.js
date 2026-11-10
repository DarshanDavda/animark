"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import ProgressBar from "@/components/ProgressBar";
import { useToast } from "@/components/Toaster";
import { userSend } from "@/lib/api";
import { displayTitle } from "@/lib/format";
import { episodeLabel } from "@/lib/watchlist";

// A small square button on --ink-raised that gets a show-colour border on hover and focus.
const square =
  "grid size-8 shrink-0 place-items-center rounded-sm border border-transparent bg-ink-raised text-paper hover:border-[var(--show)] focus-visible:border-[var(--show)] disabled:opacity-40 disabled:hover:border-transparent";

const Check = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M4.5 10.5 8.5 14.5 15.5 6" />
  </svg>
);

/**
 * The compact version of the detail page's episode control, for Watching cards on the profile:
 * "Ep 8 / 220" on the left, square minus and plus buttons on the right, the progress bar below in the
 * show colour. The same height on every card (the bar is always there), so rows line up. Progress stops at
 * the episode count, or for a show still airing at the latest aired episode; at the last episode the plus
 * becomes a check that asks "Mark as completed?" in a small popover. `--show` comes from the parent.
 */
export default function EpisodeControl({ entry, onChange }) {
  const { expire } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const wrapRef = useRef(null);
  const yesRef = useRef(null);

  const anime = entry.anime;
  const title = anime ? displayTitle(anime.title) : `show ${entry.animeId}`;
  const total = anime?.episodes ?? null;
  const aired = anime?.episodesAired ?? null;
  const limit = anime?.maxProgress ?? null; // the most episodes this show can have been watched
  const atLimit = limit !== null && entry.progress >= limit;
  // The last episode of a finished (or fully aired) run: the plus turns into "Mark as completed?".
  const atLast = total !== null && entry.progress >= total;

  useEffect(() => {
    if (!asking) return;
    yesRef.current?.focus();
    const onDown = (e) => !wrapRef.current?.contains(e.target) && setAsking(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [asking]);

  async function patch(body, message) {
    setBusy(true);
    try {
      onChange(await userSend("PATCH", `/api/watchlist/${entry.animeId}`, body));
      if (message) toast(message);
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

  const step = (delta) => patch({ progress: Math.max(0, Math.min(limit ?? 100000, entry.progress + delta)) });

  async function complete() {
    if (await patch({ status: "completed" }, "Marked as completed")) setAsking(false);
  }

  return (
    <div ref={wrapRef} className="relative mt-2">
      <div className="flex h-8 items-center justify-between gap-2">
        {/* Small and allowed to wrap onto two lines (within the same row height) so "Ep 8 / 1180 aired" fits a narrow card. */}
        <p className="min-w-0 line-clamp-2 text-xs leading-tight tabular-nums text-muted" role="status">
          {episodeLabel(entry.progress, total, aired)}
        </p>
        <div role="group" aria-label={`Episode progress for ${title}`} className="flex gap-1">
          <button type="button" aria-label="Previous episode" disabled={busy || entry.progress <= 0} onClick={() => step(-1)} className={square}>
            <span aria-hidden="true" className="text-lg leading-none">−</span>
          </button>
          {atLast ? (
            <button
              type="button"
              aria-label="Mark as completed"
              aria-haspopup="dialog"
              aria-expanded={asking}
              disabled={busy}
              onClick={() => setAsking((v) => !v)}
              className={square}
            >
              <Check />
            </button>
          ) : (
            <button type="button" aria-label="Next episode" disabled={busy || atLimit} onClick={() => step(1)} className={square}>
              <span aria-hidden="true" className="text-lg leading-none">+</span>
            </button>
          )}
        </div>
      </div>
      {/* Always present, so a show without a known episode count keeps the same height. */}
      <ProgressBar value={entry.progress} max={total || limit || 0} className="mt-1" />

      {asking && (
        <div
          role="dialog"
          aria-label="Mark as completed?"
          onKeyDown={(e) => e.key === "Escape" && setAsking(false)}
          className="absolute bottom-full right-0 z-20 mb-1 w-52 rounded-sm border border-tone bg-ink-raised p-3 text-sm"
        >
          <p className="font-bold">Mark as completed?</p>
          <p className="mt-0.5 line-clamp-2 text-muted">That was the last episode of {title}.</p>
          <p className="mt-2 flex gap-4">
            <button ref={yesRef} type="button" onClick={complete} disabled={busy} className="font-bold text-paper underline underline-offset-4 disabled:opacity-60">
              Mark as completed
            </button>
            <button type="button" onClick={() => setAsking(false)} className="text-muted underline underline-offset-4 hover:text-paper">
              Not yet
            </button>
          </p>
        </div>
      )}
    </div>
  );
}
