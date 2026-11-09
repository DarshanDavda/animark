import { Suspense } from "react";
import { randomInt } from "node:crypto";
import Image from "next/image";
import AuthForm from "@/components/AuthForm";
import Screentone from "@/components/Screentone";
import { apiGet } from "@/lib/api";
import { FALLBACK_ACCENT, readableAccent } from "@/lib/color";
import { displayTitle, nativeTitle } from "@/lib/format";

// Two columns inside the content width: a manga-style panel (angled right edge
// on desktop, angled bottom edge as a 160px strip on mobile) and the form.
// --show is set here so the form's focus ring can use the panel's colour.
function Shell({ accent = FALLBACK_ACCENT, panel, children }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:grid-cols-2 sm:gap-10 sm:py-12" style={{ "--show": accent }}>
      {/* The panel sits in a screentone gutter, like the season spread, so its angled edge reads. */}
      <Screentone className="h-40 p-1.5 sm:h-auto sm:p-2">
        <div className="auth-panel relative h-full overflow-hidden bg-ink-raised">{panel}</div>
      </Screentone>
      <div className="flex flex-col justify-center sm:px-4 sm:py-10">{children}</div>
    </div>
  );
}

// Duotone with more contrast than the detail banner: grayscale art (contrast
// boosted) multiplied onto the full show colour, so highlights become the
// accent, and an ink layer lifting the blacks so shadows become --ink.
function ShowPanel({ show, accent }) {
  const title = displayTitle(show.title);
  const native = nativeTitle(show.title);
  const image = show.coverImage?.extraLarge || show.bannerImage;
  return (
    <div className="absolute inset-0 isolate" style={{ backgroundColor: accent }}>
      <Image
        src={image}
        alt={`Key art for ${title}`}
        fill
        priority
        sizes="(min-width: 640px) 50vw, 100vw"
        className="object-cover object-top mix-blend-multiply contrast-125 grayscale"
      />
      <div className="absolute inset-0 bg-ink mix-blend-lighten" aria-hidden="true" />
      <div className="absolute inset-x-0 bottom-0">
        <span aria-hidden="true" className="block h-[3px] bg-[var(--show)]" />
        <div className="bg-ink px-4 pb-4 pt-3 max-sm:pb-5 max-sm:pr-8 sm:pb-5 sm:pr-10">
          <p className="font-display line-clamp-2 text-base sm:text-[28px]">{title}</p>
          {native && <p className="mt-1 truncate text-sm text-muted sm:text-base">{native}</p>}
        </div>
      </div>
    </div>
  );
}

// A different show from this season's list on every visit.
async function Content({ mode }) {
  let show = null;
  try {
    const shows = (await apiGet("/api/anime/seasonal")).filter((s) => s.coverImage?.extraLarge || s.bannerImage);
    if (shows.length) show = shows[randomInt(shows.length)];
  } catch {}

  const accent = show ? readableAccent(show.coverImage?.color) : FALLBACK_ACCENT;
  return (
    <Shell
      accent={accent}
      panel={show ? <ShowPanel show={show} accent={accent} /> : <Screentone className="absolute inset-0 opacity-60" />}
    >
      <Suspense>
        <AuthForm mode={mode} />
      </Suspense>
    </Shell>
  );
}

export default function AuthPage({ mode }) {
  return (
    <Suspense fallback={<Shell panel={<Screentone className="absolute inset-0" aria-busy="true" />} />}>
      <Content mode={mode} />
    </Suspense>
  );
}
