import { Suspense } from "react";
import SeasonSpread from "@/components/SeasonSpread";
import Carousel from "@/components/Carousel";
import AnimeCard from "@/components/AnimeCard";
import Screentone from "@/components/Screentone";
import Notice from "@/components/Notice";
import PersonalRow from "@/components/PersonalRow";
import { connection } from "next/server";
import { cachedGet } from "@/lib/cached";

// A failed load must never become part of the prerendered page (it would stay until the next deploy), so
// the error state waits for a real request: `connection()` pushes the rest of the render to request time.

async function Spread() {
  let shows;
  try {
    shows = await cachedGet("/api/anime/seasonal");
  } catch {
    await connection();
    return <Notice>Couldn&apos;t load this season&apos;s shows. Check your connection and try again.</Notice>;
  }
  if (shows.length === 0) return <Notice>No shows are listed for this season yet.</Notice>;
  return <SeasonSpread shows={shows} />;
}

async function Row({ title, path, seeAllHref }) {
  let shows;
  try {
    shows = await cachedGet(path);
  } catch {
    await connection();
    return (
      <section className="mx-auto max-w-6xl px-4 py-6">
        <h2 className="mb-3 text-xl font-bold">{title}</h2>
        <Notice>
          Couldn&apos;t load {title.toLowerCase()}. Check your connection and try again.
        </Notice>
      </section>
    );
  }
  if (shows.length === 0) return null; // e.g. no official free episodes right now
  return (
    <Carousel title={title} seeAllHref={seeAllHref} shows={shows}>
      {shows.map((a) => (
        <AnimeCard key={a.id} anime={a} />
      ))}
    </Carousel>
  );
}

function RowSkeleton({ title }) {
  return (
    <section className="py-6" aria-busy="true">
      <h2 className="mx-auto mb-3 max-w-6xl px-4 text-xl font-bold">{title}</h2>
      <div className="mx-auto max-w-6xl px-4">
        <div className="row-scroll flex gap-4 overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <Screentone key={i} className="aspect-[2/3] w-36 shrink-0 rounded-[4px] sm:w-40" />
          ))}
        </div>
      </div>
    </section>
  );
}

const rows = [
  { title: "Trending", path: "/api/anime/trending", seeAllHref: "/search?sort=TRENDING_DESC" },
  { title: "Watch free", path: "/api/watch/available" },
  { title: "Top rated", path: "/api/anime/top", seeAllHref: "/search?sort=SCORE_DESC" },
  { title: "Upcoming", path: "/api/anime/upcoming", seeAllHref: "/search?status=NOT_YET_RELEASED&sort=POPULARITY_DESC" },
];

export default function Home() {
  return (
    <div className="pb-10">
      <section aria-labelledby="season" className="mx-auto max-w-6xl px-4 pt-8">
        <h1 id="season" className="font-display mb-4 text-[28px] sm:text-[40px]">
          This season
        </h1>
        <Suspense fallback={<Screentone className="h-[400px] rounded-[4px] border border-tone" aria-busy="true" />}>
          <Spread />
        </Suspense>
      </section>
      <PersonalRow title="Continue the story" path="/api/recommendations/continue" />
      <PersonalRow title="Recommended for you" path="/api/recommendations" />
      {rows.map((r) => (
        <Suspense key={r.title} fallback={<RowSkeleton title={r.title} />}>
          <Row {...r} />
        </Suspense>
      ))}
    </div>
  );
}
