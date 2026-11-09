import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import AnimeCard from "@/components/AnimeCard";
import Carousel from "@/components/Carousel";
import Notice from "@/components/Notice";
import Screentone from "@/components/Screentone";
import TrailerButton from "@/components/TrailerButton";
import WatchlistControl from "@/components/WatchlistControl";
import { apiGet, ApiError } from "@/lib/api";
import { readableAccent } from "@/lib/color";
import { displayTitle, metaLine, nativeTitle, scoreLabel, sentenceCase, seasonLabel, statusLabel } from "@/lib/format";

function Skeleton() {
  return <Screentone className="h-72" aria-busy="true" />;
}

// Banner as a duotone: grayscale art multiplied onto the show colour mixed
// 55% with --ink (so highlights never go pale), with an ink layer lifting the
// blacks to --ink so it melts into the page.
function Banner({ src, accent, alt }) {
  return (
    <div
      className="relative isolate h-44 overflow-hidden sm:h-64"
      style={{ backgroundColor: `color-mix(in srgb, ${accent} 55%, var(--ink))` }}
    >
      {src ? (
        <Image src={src} alt={alt} fill priority sizes="100vw" className="object-cover mix-blend-multiply grayscale" />
      ) : (
        <Screentone className="absolute inset-0 opacity-60" />
      )}
      <div className="absolute inset-0 bg-ink mix-blend-lighten" aria-hidden="true" />
    </div>
  );
}

function Fact({ label, children }) {
  if (!children) return null;
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

async function Detail({ params }) {
  const { id } = await params;
  let a;
  // Official free episodes are optional: any failure just hides the button.
  const officialPromise = apiGet(`/api/watch/${encodeURIComponent(id)}`).catch(() => null);
  // Same for similar shows: the server returns an empty list when the recommender is down.
  const similarPromise = apiGet(`/api/anime/${encodeURIComponent(id)}/similar`).catch(() => []);
  try {
    a = await apiGet(`/api/anime/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Notice>Couldn&apos;t load this show. Check your connection and try again.</Notice>
      </div>
    );
  }

  const official = await officialPromise;
  const similar = await similarPromise;
  const firstEpisode = official?.episodes?.[0];
  const title = displayTitle(a.title);
  const accent = readableAccent(a.coverImage?.color);
  const score = scoreLabel(a.averageScore);
  const studio = a.studios.map((s) => s.name).join(", ");
  const season = [seasonLabel(a.season), a.year].filter(Boolean).join(" ");

  return (
    <article style={{ "--show": accent }}>
      <Banner src={a.bannerImage} accent={accent} alt={`Banner art for ${title}`} />

      <div className="mx-auto max-w-6xl px-4">
        <div className="-mt-20 flex flex-col gap-5 sm:-mt-24 sm:flex-row sm:items-end">
          <Screentone className="relative aspect-[2/3] w-36 shrink-0 overflow-hidden rounded-[4px] border border-ink sm:w-48">
            {a.coverImage?.extraLarge && (
              <Image src={a.coverImage.extraLarge} alt={`Cover art for ${title}`} fill priority sizes="192px" className="object-cover" />
            )}
          </Screentone>
          <div className="min-w-0 pb-1">
            <h1 className="font-display text-[28px] sm:text-[40px]">{title}</h1>
            {nativeTitle(a.title) && <p className="mt-1 text-muted">{nativeTitle(a.title)}</p>}
            <p className="mt-2 text-muted">{metaLine(a)}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <WatchlistControl key={a.id} animeId={a.id} episodes={a.episodes} />
          {firstEpisode && (
            <Link
              href={`/watch/${a.id}/${firstEpisode.episode}`}
              className="rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper"
            >
              Watch free
            </Link>
          )}
          {a.trailerYoutubeId && <TrailerButton youtubeId={a.trailerYoutubeId} title={title} />}
          {a.whereToWatch.length > 0 && (
            <a href="#where-to-watch" className="rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper">
              Where to watch
            </a>
          )}
        </div>

        <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,68ch)_16rem] md:gap-x-10">
          <section aria-labelledby="synopsis">
            <h2 id="synopsis" className="mb-2 text-xl font-bold">Synopsis</h2>
            {a.description ? (
              <p className="max-w-[68ch] whitespace-pre-line">{a.description}</p>
            ) : (
              <p className="text-muted">No synopsis is available for this show.</p>
            )}
            {a.genres.length > 0 && <p className="mt-4 text-muted">{a.genres.join(", ")}</p>}
          </section>

          <dl className="space-y-3">
            <Fact label="Score">
              {score && (
                <div>
                  <span className="font-bold">{score}</span>
                  <span className="text-muted"> out of 10</span>
                  <div className="mt-1 h-[3px] w-full bg-tone">
                    <div className="h-full bg-[var(--show)]" style={{ width: `${a.averageScore}%` }} />
                  </div>
                </div>
              )}
            </Fact>
            <Fact label="Status">{statusLabel(a.status)}</Fact>
            <Fact label="Studio">{studio}</Fact>
            <Fact label="Season">{season}</Fact>
            <Fact label="Episode length">{a.duration ? `${a.duration} minutes` : null}</Fact>
            <Fact label="Source">{a.source ? sentenceCase(a.source) : null}</Fact>
            <Fact label="Next episode">
              {a.nextAiringEpisode
                ? `Episode ${a.nextAiringEpisode.episode}, ${new Date(a.nextAiringEpisode.airingAt * 1000).toLocaleDateString("en", { month: "short", day: "numeric" })}`
                : null}
            </Fact>
          </dl>
        </div>

        {a.whereToWatch.length > 0 && (
          <section id="where-to-watch" aria-labelledby="wtw-h" className="mt-10 scroll-mt-6">
            <h2 id="wtw-h" className="mb-3 text-xl font-bold">Where to watch</h2>
            <ul className="flex flex-wrap gap-3">
              {a.whereToWatch.map((l) => (
                <li key={l.url}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-sm border border-tone px-4 py-2 font-medium hover:border-paper"
                  >
                    {l.site}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">These links open the official streaming service.</p>
          </section>
        )}

        {a.characters.length > 0 && (
          <section aria-labelledby="chars" className="mt-10">
            <h2 id="chars" className="mb-3 text-xl font-bold">Characters</h2>
            <ul className="grid grid-cols-3 gap-x-4 gap-y-5 sm:grid-cols-4 md:grid-cols-6">
              {a.characters.map((c) => (
                <li key={c.id}>
                  <Screentone className="relative aspect-square overflow-hidden rounded-[4px]">
                    {c.image && <Image src={c.image} alt={`Portrait of ${c.name}`} fill sizes="160px" className="object-cover" />}
                  </Screentone>
                  <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug">{c.name}</p>
                  <p className="text-sm text-muted">{sentenceCase(c.role)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

      </div>

      {a.relations.length > 0 && (
        <div className="mt-4 pb-6">
          <Carousel title="Relations">
            {a.relations.map((r) => (
              <AnimeCard key={r.anime.id} anime={r.anime} label={sentenceCase(r.relationType)} />
            ))}
          </Carousel>
        </div>
      )}
      {similar.length > 0 && (
        <div className="pb-6">
          <Carousel title="Similar anime">
            {similar.map((s) => (
              <AnimeCard key={s.id} anime={s} />
            ))}
          </Carousel>
        </div>
      )}
    </article>
  );
}

export default function AnimePage({ params }) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}
