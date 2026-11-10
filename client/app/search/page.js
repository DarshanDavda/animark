import { Suspense } from "react";
import Link from "next/link";
import FilterBar from "@/components/FilterBar";
import AnimeCard from "@/components/AnimeCard";
import Notice from "@/components/Notice";
import Screentone from "@/components/Screentone";
import { apiGet } from "@/lib/api";

// "Search" on its own; "Results for "fri"" with a query. Result pages aren't worth indexing.
export async function generateMetadata({ searchParams }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 60);
  return q
    ? { title: `Results for “${q}”`, robots: { index: false, follow: true } }
    : { title: "Search", description: "Search anime by title and filter by genre, year, season, format and status." };
}

const KEYS = ["q", "genre", "year", "season", "format", "status", "sort", "page"];

function pick(sp) {
  const out = {};
  for (const k of KEYS) {
    const v = Array.isArray(sp[k]) ? sp[k][0] : sp[k];
    if (v) out[k] = v;
  }
  return out;
}

function pageHref(filters, page) {
  const next = new URLSearchParams(filters);
  if (page > 1) next.set("page", String(page));
  else next.delete("page");
  const qs = next.toString();
  return qs ? `/search?${qs}` : "/search";
}

// Genre names come from our API (which gets them from AniList). If that fails
// the filter bar still works; the genre select just has no options.
async function Filters() {
  let genres = [];
  try {
    genres = await apiGet("/api/anime/genres");
  } catch {}
  return <FilterBar genres={genres} />;
}

async function Results({ searchParams }) {
  const filters = pick(await searchParams);
  let data;
  try {
    data = await apiGet(`/api/anime/search?${new URLSearchParams(filters)}`);
  } catch (err) {
    return (
      <Notice>
        {err.status === 400
          ? "Some of these filters aren't valid. Clear the filters and try again."
          : "Couldn't load results. Try again."}
      </Notice>
    );
  }

  if (data.results.length === 0) {
    return <Notice>No shows match these filters. Try removing a filter or changing the search.</Notice>;
  }

  const page = data.page;
  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {data.results.map((a) => (
          <li key={a.id}>
            <AnimeCard anime={a} className="w-full" />
          </li>
        ))}
      </ul>
      {(page > 1 || data.hasNextPage) && (
        <nav aria-label="Pages" className="mt-8 flex items-center gap-6 text-sm">
          {page > 1 && (
            <Link href={pageHref(filters, page - 1)} className="text-paper underline underline-offset-4">
              Previous page
            </Link>
          )}
          <span className="text-muted">Page {page}</span>
          {data.hasNextPage && (
            <Link href={pageHref(filters, page + 1)} className="text-paper underline underline-offset-4">
              Next page
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function ResultsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6" aria-busy="true">
      {Array.from({ length: 12 }, (_, i) => (
        <Screentone key={i} className="aspect-[2/3] rounded-[4px]" />
      ))}
    </div>
  );
}

export default function SearchPage({ searchParams }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display mb-6 text-[28px] sm:text-[40px]">Search</h1>
      <Suspense fallback={<Screentone className="h-40 rounded-[4px] border border-tone" aria-busy="true" />}>
        <Filters />
      </Suspense>
      <section aria-label="Results" className="mt-8">
        <Suspense fallback={<ResultsSkeleton />}>
          <Results searchParams={searchParams} />
        </Suspense>
      </section>
    </div>
  );
}
