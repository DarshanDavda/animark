"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import Notice from "@/components/Notice";
import Screentone from "@/components/Screentone";
import { useToast } from "@/components/Toaster";
import { apiGet, userSend } from "@/lib/api";
import { timeAgo } from "@/lib/time";

const MAX = 2000;
const outlineButton = "rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper disabled:opacity-60";

// Spoiler comments stay blurred (and hidden from assistive tech) until the reader asks.
function CommentBody({ text, spoiler }) {
  const [revealed, setRevealed] = useState(false);
  const hidden = spoiler && !revealed;
  return (
    <div className="relative mt-1 max-w-[68ch]">
      <p
        className={`whitespace-pre-wrap break-words ${hidden ? "select-none" : ""}`}
        style={hidden ? { filter: "blur(8px)" } : undefined}
        aria-hidden={hidden || undefined}
        inert={hidden || undefined}
      >
        {text}
      </p>
      {hidden && (
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="rounded-sm border border-tone bg-ink-raised px-3 py-1 text-sm font-bold hover:border-paper"
          >
            Show spoiler
          </button>
        </div>
      )}
    </div>
  );
}

function CommentItem({ comment, now, own, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    const ok = await onDelete(comment.id);
    if (!ok) {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="border-t border-tone py-4">
      <p className="flex flex-wrap items-baseline gap-x-3 text-sm">
        <span className="font-bold">{comment.userName}</span>
        <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()} className="text-muted">
          {now ? timeAgo(comment.createdAt, now) : ""}
        </time>
        {comment.spoiler && <span className="text-muted">Spoiler</span>}
      </p>
      <CommentBody text={comment.text} spoiler={comment.spoiler} />
      {own && (
        <div className="mt-2 text-sm">
          {confirming ? (
            <span className="flex flex-wrap items-center gap-3">
              <span>Delete this comment?</span>
              <button type="button" onClick={remove} disabled={busy} className="font-bold underline underline-offset-4 disabled:opacity-60">
                Delete
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="text-muted underline underline-offset-4 hover:text-paper">
                Keep
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="text-muted underline underline-offset-4 hover:text-paper">
              Delete
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Composer({ animeId, episode, onPosted }) {
  const { expire } = useAuth();
  const toast = useToast();
  const [text, setText] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = `comment-${episode ?? "show"}`;

  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const comment = await userSend("POST", `/api/anime/${animeId}/comments`, { text, spoiler, episode });
      setText("");
      setSpoiler(false);
      onPosted(comment);
      toast("Comment posted");
    } catch (err) {
      expire(err);
      setError(
        err.status === 0
          ? "Couldn't reach the server. Check your connection and try again."
          : err.status === 401
            ? "Your session has expired. Log in again."
            : `Couldn't post your comment. ${err.message}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-[68ch]">
      <label htmlFor={id} className="mb-1 block font-medium">
        Add a comment
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX}
        rows={3}
        className="w-full rounded-sm border border-tone bg-ink-raised p-3"
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={spoiler} onChange={(e) => setSpoiler(e.target.checked)} className="size-4 accent-[var(--fallback-accent)]" />
          Contains spoilers
        </label>
        <span className="text-sm text-muted">
          {text.length.toLocaleString("en")} of {MAX.toLocaleString("en")}
        </span>
        <button type="submit" disabled={busy || !text.trim()} className="ml-auto rounded-sm bg-paper px-4 py-2 font-bold text-ink disabled:opacity-60">
          Post comment
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-paper">
          {error}
        </p>
      )}
    </form>
  );
}

/**
 * Comments for a show (no `episode`) or for one episode. Anyone can read; posting needs a login.
 * With `hiddenUntilShown`, nothing is shown or even fetched until the reader clicks "Show comments".
 */
export default function Comments({ animeId, episode, hiddenUntilShown = false }) {
  const { user, loading: authLoading, expire } = useAuth();
  const toast = useToast();
  const pathname = usePathname();
  const [shown, setShown] = useState(!hiddenUntilShown);
  const [state, setState] = useState({ status: hiddenUntilShown ? "idle" : "loading", comments: [], hasMore: false });
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [now, setNow] = useState(null); // set once comments arrive, so server and browser render the same thing

  const path = `/api/anime/${animeId}/comments${episode ? `?episode=${episode}` : ""}`;
  const key = episode ?? "show";

  useEffect(() => {
    if (!shown) return;
    let cancelled = false;
    apiGet(path)
      .then((d) => {
        if (cancelled) return;
        setNow(Date.now());
        setState({ status: "ready", comments: d.comments, hasMore: d.hasMore });
      })
      .catch(() => !cancelled && setState({ status: "error", comments: [], hasMore: false }));
    return () => {
      cancelled = true;
    };
  }, [shown, path, attempt]);

  async function loadMore() {
    setLoadingMore(true);
    const last = state.comments[state.comments.length - 1];
    try {
      const d = await apiGet(`${path}${path.includes("?") ? "&" : "?"}before=${last.id}`);
      setState((s) => ({ ...s, comments: [...s.comments, ...d.comments], hasMore: d.hasMore }));
    } catch {
      toast("Couldn't load more comments. Check your connection and try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  // Returns true when the comment is gone (so its row unmounts).
  async function remove(id) {
    try {
      await userSend("DELETE", `/api/anime/${animeId}/comments/${id}`);
      setState((s) => ({ ...s, comments: s.comments.filter((c) => c.id !== id) }));
      toast("Comment deleted");
      return true;
    } catch (err) {
      expire(err);
      toast(err.status === 401 ? "Your session has expired. Log in again." : `Couldn't delete the comment. ${err.message}`);
      return false;
    }
  }

  const heading = episode ? `Episode ${episode} comments` : "Comments";

  if (!shown) {
    return (
      <section aria-labelledby={`comments-h-${key}`} className="mt-10 max-w-[68ch]">
        <h2 id={`comments-h-${key}`} className="mb-1 text-xl font-bold">
          {heading}
        </h2>
        <p className="mb-3 text-muted">Comments here are about events in this episode and may contain spoilers.</p>
        <button
          type="button"
          onClick={() => {
            setState({ status: "loading", comments: [], hasMore: false });
            setShown(true);
          }}
          className={outlineButton}
        >
          Show comments
        </button>
      </section>
    );
  }

  return (
    <section aria-labelledby={`comments-h-${key}`} className="mt-10">
      <h2 id={`comments-h-${key}`} className="mb-3 text-xl font-bold">
        {heading}
      </h2>

      {authLoading ? null : user ? (
        <Composer
          animeId={animeId}
          episode={episode}
          onPosted={(c) => {
            setNow(Date.now());
            setState((s) => ({ ...s, status: "ready", comments: [c, ...s.comments] }));
          }}
        />
      ) : (
        <p>
          <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="underline underline-offset-4">
            Log in
          </Link>{" "}
          to post a comment.
        </p>
      )}

      <div className="mt-6 max-w-[68ch]">
        {state.status === "loading" && <Screentone className="h-32 rounded-[4px]" aria-busy="true" />}
        {state.status === "error" && (
          <Notice>
            Couldn&apos;t load comments. Check your connection and{" "}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                setState({ status: "loading", comments: [], hasMore: false });
                setAttempt((a) => a + 1);
              }}
            >
              try again
            </button>
            .
          </Notice>
        )}
        {state.status === "ready" && state.comments.length === 0 && (
          <Notice>{episode ? "No comments on this episode yet. Be the first." : "No comments yet. Be the first."}</Notice>
        )}
        {state.status === "ready" && state.comments.length > 0 && (
          <>
            <ul className="border-b border-tone">
              {state.comments.map((c) => (
                <CommentItem key={c.id} comment={c} now={now} own={user?.id === c.userId} onDelete={remove} />
              ))}
            </ul>
            {state.hasMore && (
              <button type="button" onClick={loadMore} disabled={loadingMore} className={`mt-4 ${outlineButton}`}>
                {loadingMore ? "Loading" : "Load more"}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
