"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import AnimeCard from "@/components/AnimeCard";
import Avatar from "@/components/Avatar";
import EpisodeControl from "@/components/EpisodeControl";
import Notice from "@/components/Notice";
import ProgressBar from "@/components/ProgressBar";
import Screentone from "@/components/Screentone";
import { useToast } from "@/components/Toaster";
import { userGet, userSend } from "@/lib/api";
import { readableAccent } from "@/lib/color";
import { displayTitle } from "@/lib/format";
import { PhotoError, avatarFromFile } from "@/lib/photo";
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
      <p className="text-sm text-muted">{progressLabel(entry.progress, episodes)}</p>
      {episodes ? <ProgressBar value={entry.progress} max={episodes} className="mt-1" /> : null}
    </div>
  );
}

// One card. In the Watching tab the episode control sits at the bottom of the card, so controls line up
// across a row whatever the title length; other tabs show the plain progress text.
function Entry({ entry, onChange }) {
  const watching = entry.status === "watching";
  const footer = watching ? null : <Progress entry={entry} />;
  return (
    <div className="flex h-full flex-col">
      <div className="flex-1">
        {entry.anime ? (
          <AnimeCard anime={entry.anime} className="w-full" footer={footer} />
        ) : (
          // AniList was unreachable when this list loaded: still link to the show.
          <Link href={`/anime/${entry.animeId}`} className="block w-full">
            <Screentone className="aspect-[2/3] rounded-[4px]" />
            <p className="mt-1 text-base font-medium">Show {entry.animeId}</p>
            {footer}
          </Link>
        )}
      </div>
      {watching && <EpisodeControl entry={entry} onChange={onChange} />}
    </div>
  );
}

// Upload your own photo, pick one of your watchlist shows as your avatar (its cover, cropped to the avatar
// shape), or go back to your initial.
function AvatarPicker({ entries }) {
  const { user, expire, updateUser } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);
  const choices = entries.filter((e) => e.anime?.coverImage?.large);
  const hasPhoto = user.avatar?.startsWith("/");

  async function change(send, message) {
    setBusy(true);
    try {
      updateUser(await send());
      toast(message);
    } catch (err) {
      expire(err);
      if (err instanceof PhotoError) toast(err.message);
      else toast(err.status === 0 ? "Couldn't reach the server. Check your connection and try again." : `Couldn't change your avatar. ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const choose = (animeId, message) => change(() => userSend("PATCH", "/api/auth/avatar", { animeId }), message);

  function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same file again still fires a change
    if (!file) return;
    change(async () => userSend("PUT", "/api/auth/avatar/photo", await avatarFromFile(file)), "Photo uploaded");
  }

  return (
    <section aria-labelledby="avatar-h" className="mt-6">
      <h2 id="avatar-h" className="mb-2 text-xl font-bold">
        Avatar
      </h2>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Avatar name={user.name} image={user.avatar} size={64} />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="avatar-choices"
          className="rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper"
        >
          Choose a show
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
          className="rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper disabled:opacity-60"
        >
          {hasPhoto ? "Upload a new photo" : "Upload a photo"}
        </button>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} className="sr-only" tabIndex={-1} aria-hidden="true" />
        {user.avatar && (
          <button type="button" disabled={busy} onClick={() => choose(null, "Avatar reset to your initial")} className="text-muted underline underline-offset-4 hover:text-paper disabled:opacity-60">
            Use my initial
          </button>
        )}
      </div>
      {open && (
        <div id="avatar-choices" className="mt-4">
          {choices.length === 0 ? (
            <p className="text-muted">Add a show to your watchlist, then you can use its cover as your avatar.</p>
          ) : (
            <>
              <p className="mb-2 text-muted">Choose a show from your watchlist.</p>
              <ul className="flex flex-wrap gap-3">
                {choices.map((e) => {
                  const title = displayTitle(e.anime.title);
                  const current = user.avatarAnimeId === e.animeId;
                  return (
                    <li key={e.animeId} style={{ "--show": readableAccent(e.anime.coverImage?.color) }}>
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={current}
                        aria-label={`Use ${title} as your avatar`}
                        title={title}
                        onClick={() => choose(e.animeId, "Avatar changed")}
                        className="block rounded-sm pb-1 disabled:opacity-60"
                      >
                        <Avatar name={user.name} image={e.anime.coverImage.large} size={56} />
                        <span aria-hidden="true" className={`mt-1 block h-[3px] ${current ? "bg-[var(--show)]" : "bg-transparent"}`} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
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

      {data && <AvatarPicker entries={entries} />}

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
