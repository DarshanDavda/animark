"use client";

import { useEffect, useRef, useState } from "react";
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
  const spread = useRef(null);

  // Hovering or focusing a panel tints the screentone dots in the gutters around it with that
  // show's colour: a circle of coloured dots centred on the panel, fading out with distance.
  // Set straight on the element (no re-render); the last colour stays while the tint fades out.
  function tint(e, accent) {
    const el = spread.current;
    const p = e.currentTarget;
    if (!el) return;
    el.style.setProperty("--dots", accent);
    el.style.setProperty("--cx", `${p.offsetLeft + p.offsetWidth / 2}px`);
    el.style.setProperty("--cy", `${p.offsetTop + p.offsetHeight / 2}px`);
    el.style.setProperty("--r", `${Math.max(p.offsetWidth, p.offsetHeight) / 2}px`);
    el.dataset.active = "true";
  }
  const untint = () => {
    if (spread.current) spread.current.dataset.active = "false";
  };

  return (
    <Screentone ref={spread} className={`season-spread ${animate ? "season-spread-animate" : ""}`}>
      {panels.map((show, i) => {
        const title = displayTitle(show.title);
        const accent = readableAccent(show.coverImage?.color);
        const image = i < 3 && show.bannerImage ? show.bannerImage : show.coverImage?.extraLarge;
        // Panel 1 is the page's largest image: preloaded and fetched at high priority. Panels 2 and 3 are
        // also on screen at first paint, so they load eagerly; the rest wait until they're near the viewport.
        const sizes =
          i === 0
            ? "(min-width: 1152px) 768px, (min-width: 768px) 66vw, 100vw"
            : "(min-width: 1152px) 384px, (min-width: 768px) 33vw, 50vw";
        return (
          <Link
            key={show.id}
            href={`/anime/${show.id}`}
            className={`spread-panel spread-panel-${i + 1}`}
            style={{ "--show": accent, "--i": i }}
            onPointerEnter={(e) => tint(e, accent)}
            onPointerLeave={untint}
            onFocus={(e) => tint(e, accent)}
            onBlur={untint}
          >
            {image && (
              <Image
                src={image}
                alt={`Key art for ${title}`}
                fill
                sizes={sizes}
                className="object-cover"
                quality={60}
                preload={i === 0}
                fetchPriority={i === 0 ? "high" : undefined}
                loading={i < 3 ? "eager" : "lazy"}
              />
            )}
            <div className="spread-caption">
              <span aria-hidden="true" className="block h-[3px] bg-[var(--show)]" />
              <div className="bg-ink px-3 pb-2 pt-1.5">
                <h2 className="font-display line-clamp-2 text-base md:text-[20px]">{title}</h2>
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
