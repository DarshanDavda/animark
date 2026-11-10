import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import Comments from "@/components/Comments";
import Notice from "@/components/Notice";
import Screentone from "@/components/Screentone";
import ShowTheme from "@/components/ShowTheme";
import WatchPlayer from "@/components/WatchPlayer";
import { apiGet, ApiError } from "@/lib/api";
import { readableAccent } from "@/lib/color";
import { displayTitle } from "@/lib/format";
import { snippet } from "@/lib/seo";

export async function generateMetadata({ params }) {
  const { anilistId, episode } = await params;
  let anime;
  try {
    anime = await apiGet(`/api/anime/${encodeURIComponent(anilistId)}`);
  } catch {
    return { title: "Watch" };
  }
  const show = displayTitle(anime.title);
  const title = `${show}, episode ${episode}`;
  const description = snippet(`Watch episode ${episode} of ${show} free from the official publisher on YouTube. ${anime.description ?? ""}`);
  const cover = anime.coverImage?.extraLarge;
  return {
    title,
    description,
    alternates: { canonical: `/watch/${anime.id}/${episode}` },
    openGraph: {
      title: `${title} · AniMark`,
      description,
      url: `/watch/${anime.id}/${episode}`,
      type: "website",
      images: cover ? [{ url: cover, alt: `Cover art for ${show}` }] : undefined,
    },
    twitter: { card: cover ? "summary_large_image" : "summary", title: `${title} · AniMark`, description, images: cover ? [cover] : undefined },
  };
}

async function Watch({ params }) {
  const { anilistId, episode } = await params;
  const current = /^\d{1,4}$/.test(episode) ? Number(episode) : NaN;
  if (!/^\d{1,9}$/.test(anilistId) || Number.isNaN(current)) notFound();

  let anime, official;
  try {
    [anime, official] = await Promise.all([
      apiGet(`/api/anime/${anilistId}`), // independent, so they run in parallel
      apiGet(`/api/watch/${anilistId}`),
    ]);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Notice>Couldn&apos;t load this episode. Check your connection and try again.</Notice>
      </div>
    );
  }
  if (!official.episodes.some((e) => e.episode === current)) notFound();

  const title = displayTitle(anime.title);
  const accent = readableAccent(anime.coverImage?.color);
  return (
    <div className="mx-auto max-w-6xl px-4 py-6" style={{ "--show": accent }}>
      <ShowTheme accent={accent} />
      <h1 className="font-display mb-4 text-[28px] sm:text-[40px]">{title}</h1>
      <WatchPlayer animeId={anime.id} title={title} episodes={official.episodes} current={current} />
      <Comments key={current} animeId={anime.id} episode={current} hiddenUntilShown />
      <p className="mt-10 max-w-[68ch] text-sm text-muted">
        Free episodes are streamed from {official.channel.name} on YouTube, the official publisher.{" "}
        <Link href={`/anime/${anime.id}`} className="underline underline-offset-4 hover:text-paper">
          Back to the show
        </Link>
      </p>
    </div>
  );
}

export default function WatchPage({ params }) {
  return (
    <Suspense fallback={<Screentone className="mx-auto my-6 h-96 max-w-6xl" aria-busy="true" />}>
      <Watch params={params} />
    </Suspense>
  );
}
