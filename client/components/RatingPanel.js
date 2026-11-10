"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";
import { userGet, userSend } from "@/lib/api";
import { scoreLabel } from "@/lib/format";

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

// The detail page's score facts: AniList's score and the site's own average as two clearly
// separate numbers, plus the viewer's own 1-10 rating. Rendered inside the page's <dl>;
// --show (the show's colour) is set by the page.
export default function RatingPanel({ animeId, anilistScore, initial }) {
  const { user, loading, expire } = useAuth();
  const toast = useToast();
  const [stats, setStats] = useState(initial); // { average (null until 3 ratings), count }
  const [mine, setMine] = useState(null);
  const [busy, setBusy] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    userGet(`/api/anime/${animeId}/rating`)
      .then((d) => {
        if (cancelled) return;
        setStats({ average: d.average, count: d.count });
        setMine(d.mine);
      })
      .catch((err) => !cancelled && expire(err));
    return () => {
      cancelled = true;
    };
  }, [userId, animeId, expire]);

  async function change(request, message) {
    setBusy(true);
    try {
      const d = await request();
      setStats({ average: d.average, count: d.count });
      setMine(d.mine);
      toast(message(d.mine));
    } catch (err) {
      expire(err);
      toast(
        err.status === 401
          ? "Your session has expired. Log in again."
          : err.status === 0
            ? "Couldn't reach the server. Check your connection and try again."
            : `Couldn't save your rating. ${err.message}`,
      );
    } finally {
      setBusy(false);
    }
  }

  const rate = (score) => {
    if (score === mine) return;
    change(() => userSend("POST", `/api/anime/${animeId}/rating`, { score }), (m) => `Rated ${m} out of 10`);
  };
  const clear = () => change(() => userSend("DELETE", `/api/anime/${animeId}/rating`), () => "Rating removed");

  const score = scoreLabel(anilistScore);
  const loggedIn = !loading && user;
  const ownRating = loggedIn ? mine : null;

  return (
    <>
      {score && (
        <div>
          <dt className="text-sm text-muted">AniList score</dt>
          <dd>
            <span className="font-bold">{score}</span>
            <span className="text-muted"> out of 10</span>
            <div className="mt-1 h-[3px] w-full bg-tone">
              <div className="h-full bg-[var(--show)]" style={{ width: `${anilistScore}%` }} />
            </div>
          </dd>
        </div>
      )}

      {stats.average !== null && (
        <div>
          <dt className="text-sm text-muted">Site rating</dt>
          <dd>
            <span className="font-bold">{stats.average.toFixed(1)}</span>
            <span className="text-muted"> out of 10, from {stats.count.toLocaleString("en")} ratings on this site</span>
            <div className="mt-1 h-[3px] w-full bg-tone">
              <div className="h-full bg-[var(--show)]" style={{ width: `${stats.average * 10}%` }} />
            </div>
          </dd>
        </div>
      )}

      <div>
        <dt className="text-sm text-muted">Your rating</dt>
        <dd>
          {loading ? (
            <span className="text-muted">&nbsp;</span>
          ) : !user ? (
            <Link href={`/login?next=${encodeURIComponent(`/anime/${animeId}`)}`} className="underline underline-offset-4">
              Log in to rate this show
            </Link>
          ) : (
            <>
              <div role="group" aria-label="Your rating, 1 to 10" className="grid grid-cols-5 gap-1.5">
                {SCORES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => rate(s)}
                    disabled={busy}
                    aria-pressed={ownRating === s}
                    className={`h-9 rounded-sm text-center disabled:opacity-60 ${
                      ownRating === s
                        ? "border-2 border-[var(--show)] font-bold text-paper"
                        : "border border-tone text-muted hover:border-paper hover:text-paper"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {ownRating ? (
                <div className="mt-2">
                  <span className="font-bold">{ownRating}</span>
                  <span className="text-muted"> out of 10, </span>
                  <button type="button" onClick={clear} disabled={busy} className="text-muted underline underline-offset-4 hover:text-paper disabled:opacity-60">
                    Remove rating
                  </button>
                  <div className="mt-1 h-[3px] w-full bg-tone">
                    <div className="h-full bg-[var(--show)]" style={{ width: `${ownRating * 10}%` }} />
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-sm text-muted">Pick a number from 1 to 10.</p>
              )}
            </>
          )}
        </dd>
      </div>
    </>
  );
}
