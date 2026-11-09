"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import Screentone from "@/components/Screentone";
import { readableAccent } from "@/lib/color";
import { displayTitle, nativeTitle } from "@/lib/format";

// Module state survives client-side navigation, so the entrance plays once per
// page load rather than every time the user comes back to the homepage.
let hasPlayed = false;

// Panel 1 is the most popular show and gets the biggest panel; sizes step down
// with popularity rank. Layout and the angled gutters live in globals.css.
export default function SeasonSpread({ shows }) {
  const [animate] = useState(() => !hasPlayed);
  useEffect(() => {
    hasPlayed = true;
  }, []);

  const panels = shows.slice(0, 6);

  return (
    <Screentone className={`season-spread ${animate ? "season-spread-animate" : ""}`}>
      {panels.map((show, i) => {
        const title = displayTitle(show.title);
        const accent = readableAccent(show.coverImage?.color);
        const image = i < 3 && show.bannerImage ? show.bannerImage : show.coverImage?.extraLarge;
        return (
          <Link
            key={show.id}
            href={`/anime/${show.id}`}
            className={`spread-panel spread-panel-${i + 1}`}
            style={{ "--show": accent, "--i": i }}
          >
            {image && (
              <Image
                src={image}
                alt={`Key art for ${title}`}
                fill
                sizes={i === 0 ? "(min-width: 768px) 66vw, 100vw" : "(min-width: 768px) 33vw, 50vw"}
                className="object-cover"
                priority={i < 2}
              />
            )}
            <div className="spread-caption">
              <span aria-hidden="true" className="block h-[3px] bg-[var(--show)]" />
              <div className="bg-ink px-3 pb-2 pt-1.5">
                <h3 className="font-display line-clamp-2 text-base md:text-[20px]">{title}</h3>
                {nativeTitle(show.title) && (
                  <p className="truncate text-sm text-muted">{nativeTitle(show.title)}</p>
                )}
              </div>
            </div>
          </Link>
        );
      })}
    </Screentone>
  );
}
