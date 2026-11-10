"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";
import Screentone from "@/components/Screentone";
import { userGet, userSend } from "@/lib/api";
import { isLatinTitle } from "@/lib/format";

const outlineButton = "rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper";
const disabledButton = "rounded-sm border border-tone px-4 py-2 font-bold text-muted opacity-50";

let apiPromise;
// Loads YouTube's IFrame Player API once per page.
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = undefined;
      reject(new Error("YouTube player failed to load"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

// The YouTube player is left exactly as YouTube serves it: its controls,
// branding and any ads are untouched. If it can't play the video (removed,
// region block, embedding disabled: errors 100, 101, 150) we say so and link out.
function Player({ videoId, title, onEnded }) {
  const holder = useRef(null);
  const endedRef = useRef(onEnded);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    endedRef.current = onEnded;
  });

  useEffect(() => {
    const wrap = holder.current;
    let player;
    let cancelled = false;
    // YouTube replaces this element with its iframe; React never sees inside.
    const target = document.createElement("div");
    wrap.appendChild(target);

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(target, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { rel: 0, playsinline: 1, origin: window.location.origin },
          events: {
            onStateChange: (e) => e.data === YT.PlayerState.ENDED && endedRef.current?.(),
            onError: () => setFailed(true),
          },
        });
      })
      .catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
      try {
        player?.destroy();
      } catch {}
      wrap.replaceChildren();
    };
  }, [videoId]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-[4px] border border-tone bg-ink">
      <Screentone className="absolute inset-0" aria-hidden="true" />
      <div ref={holder} className="absolute inset-0 [&_iframe]:size-full" aria-label={`Video player for ${title}`} />
      {failed && (
        <div className="absolute inset-0 grid place-items-center bg-ink p-4 text-center" role="alert">
          <div>
            <p className="text-xl font-bold">This episode can&apos;t play here</p>
            <p className="mt-1 text-muted">It may be removed or blocked in your region. You can still watch it on YouTube.</p>
            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block rounded-sm bg-paper px-4 py-2 font-bold text-ink"
            >
              Watch on YouTube
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WatchPlayer({ animeId, title, episodes, current }) {
  const { user, expire } = useAuth();
  const toast = useToast();
  const userId = user?.id;
  const index = episodes.findIndex((e) => e.episode === current);
  const ep = episodes[index];
  const prev = episodes[index - 1];
  const next = episodes[index + 1];
  const href = (e) => `/watch/${animeId}/${e.episode}`;

  // When an episode finishes: add the show as Watching, or move progress forward.
  async function recordProgress() {
    if (!userId) return;
    try {
      const { entry } = await userGet(`/api/watchlist/${animeId}`);
      if (!entry) {
        const added = await userSend("POST", "/api/watchlist", { animeId, status: "watching", progress: ep.episode });
        toast(`Added to watchlist, watched episode ${added.progress}`);
      } else if (entry.progress < ep.episode) {
        // The server caps progress at what has aired, so report what it saved.
        const saved = await userSend("PATCH", `/api/watchlist/${animeId}`, {
          progress: ep.episode,
          ...(entry.status === "plan_to_watch" || entry.status === "dropped" ? { status: "watching" } : {}),
        });
        toast(`Progress saved: episode ${saved.progress}`);
      }
    } catch (err) {
      expire(err);
      toast("Couldn't save your progress. Check your connection and try again.");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        <Player key={ep.videoId} videoId={ep.videoId} title={ep.title} onEnded={recordProgress} />
        <h2 className="mt-3 text-xl font-bold">Episode {ep.episode}</h2>
        {isLatinTitle(ep.title) && <p className="text-muted">{ep.title}</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          {prev ? (
            <Link href={href(prev)} className={outlineButton}>
              Previous episode
            </Link>
          ) : (
            <span className={disabledButton} aria-disabled="true">
              Previous episode
            </span>
          )}
          {next ? (
            <Link href={href(next)} className={outlineButton}>
              Next episode
            </Link>
          ) : (
            <span className={disabledButton} aria-disabled="true">
              Next episode
            </span>
          )}
          <Link href={`/anime/${animeId}`} className={outlineButton}>
            About {title}
          </Link>
        </div>
      </div>

      <nav aria-label="Episodes">
        <h2 className="mb-2 text-xl font-bold">Episodes</h2>
        <ol className="max-h-[28rem] space-y-1 overflow-y-auto pr-1 lg:max-h-[calc(100vh-14rem)]">
          {episodes.map((e) => {
            const active = e.episode === current;
            return (
              <li key={e.videoId}>
                <Link
                  href={href(e)}
                  aria-current={active ? "true" : undefined}
                  className={`flex items-center gap-3 border-l-[3px] py-1 pl-2 pr-1 hover:bg-ink-raised ${
                    active ? "border-[var(--show)] bg-ink-raised" : "border-transparent"
                  }`}
                >
                  <Screentone className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-[4px]">
                    {e.thumbnail && <Image src={e.thumbnail} alt="" fill sizes="96px" className="object-cover" />}
                  </Screentone>
                  <span className="min-w-0">
                    <span className="block font-bold">Episode {e.episode}</span>
                    {isLatinTitle(e.title) && <span className="line-clamp-2 text-sm text-muted">{e.title}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
