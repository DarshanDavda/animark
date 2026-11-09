import Link from "next/link";
import Image from "next/image";
import Screentone from "@/components/Screentone";
import { readableAccent } from "@/lib/color";
import { displayTitle, metaLine, scoreLabel } from "@/lib/format";

// Poster card: no box, no shadow. Hover or focus shows a 3px bar in the
// show's colour under the image and fades the score in.
export default function AnimeCard({ anime, label, footer, className = "w-36 shrink-0 sm:w-40" }) {
  const title = displayTitle(anime.title);
  const score = scoreLabel(anime.averageScore);
  const meta = metaLine(anime);

  return (
    <Link
      href={`/anime/${anime.id}`}
      className={`group block ${className}`}
      style={{ "--show": readableAccent(anime.coverImage?.color) }}
    >
      <div className="relative">
        <Screentone className="relative aspect-[2/3] overflow-hidden rounded-[4px]">
          {anime.coverImage?.extraLarge && (
            <Image
              src={anime.coverImage.extraLarge}
              alt={`Cover art for ${title}`}
              fill
              sizes="160px"
              className="object-cover"
            />
          )}
        </Screentone>
        {score && (
          <span className="absolute right-1.5 top-1.5 rounded-[3px] bg-ink px-1.5 text-sm font-bold text-paper opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <span className="sr-only">Score </span>
            {score}
          </span>
        )}
        <span
          aria-hidden="true"
          className="mt-1 block h-[3px] bg-[var(--show)] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      </div>
      <h3 className="line-clamp-2 text-base font-medium leading-snug text-paper">{title}</h3>
      {meta && <p className="mt-0.5 text-sm text-muted">{meta}</p>}
      {label && (
        <p className="line-clamp-1 text-sm text-muted" title={label}>
          {label}
        </p>
      )}
      {footer}
    </Link>
  );
}
