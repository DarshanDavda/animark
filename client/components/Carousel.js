"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { readableAccent } from "@/lib/color";

const navButton =
  "size-8 place-items-center rounded-sm bg-ink-raised text-paper hover:bg-tone disabled:opacity-40 disabled:hover:bg-ink-raised";

function Chevron({ direction }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d={direction === "left" ? "M12.5 4.5 7 10l5.5 5.5" : "M7.5 4.5 13 10l-5.5 5.5"} />
    </svg>
  );
}

// A titled row of poster cards: horizontal scroll with snap, no native
// scrollbar, plain title, a text link ("See all") and previous/next buttons
// (hidden on touch devices, where swiping works). The header sits in the
// centred content column; the scroll strip runs to the viewport's right edge
// while its first card lines up with the header (see .row-scroll). Under the title
// runs a "colour script": a 4px strip with one equal segment per card, in each show's colour.
export default function Carousel({ title, seeAllHref, shows = [], children }) {
  const id = `row-${title.toLowerCase().replace(/\W+/g, "-")}`;
  const scroller = useRef(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });

  const update = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const atStart = el.scrollLeft <= 1;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    setEdges((e) => (e.atStart === atStart && e.atEnd === atEnd ? e : { atStart, atEnd }));
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update]);

  // One visible page: as many whole cards as fit between the row's paddings.
  function scrollByPage(direction) {
    const el = scroller.current;
    const first = el.firstElementChild;
    if (!first) return;
    const style = getComputedStyle(el);
    const gap = parseFloat(style.columnGap) || 0;
    const step = first.getBoundingClientRect().width + gap;
    const visible = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const cards = Math.max(1, Math.floor((visible + gap) / step));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direction * cards * step, behavior: reduce ? "auto" : "smooth" });
  }

  // `shows` is the same list the cards were made from (children are opaque to a client component).
  const colours = shows.map((s) => readableAccent(s.coverImage?.color));

  return (
    <section aria-labelledby={id} className="py-6">
      <div className="mx-auto mb-2 flex max-w-6xl items-center justify-between gap-4 px-4">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        <div className="flex items-center gap-3">
          {seeAllHref && (
            <Link href={seeAllHref} className="text-sm text-muted underline underline-offset-4 hover:text-paper">
              See all
            </Link>
          )}
          <div className="row-nav flex gap-1">
            <button type="button" aria-label="Scroll left" disabled={edges.atStart} onClick={() => scrollByPage(-1)} className={`${navButton} grid`}>
              <Chevron direction="left" />
            </button>
            <button type="button" aria-label="Scroll right" disabled={edges.atEnd} onClick={() => scrollByPage(1)} className={`${navButton} grid`}>
              <Chevron direction="right" />
            </button>
          </div>
        </div>
      </div>
      {colours.length > 0 && (
        <div className="mx-auto mb-4 max-w-6xl px-4" aria-hidden="true">
          <div className="flex h-1 overflow-hidden rounded-[2px]">
            {colours.map((c, i) => (
              <span key={i} className="flex-1" style={{ backgroundColor: c }} />
            ))}
          </div>
        </div>
      )}
      <div className="mx-auto max-w-6xl px-4">
        <div
          ref={scroller}
          onScroll={update}
          className="row-scroll flex snap-x snap-proximity gap-4 overflow-x-auto pb-3 [&>*]:snap-start"
        >
          {children}
        </div>
      </div>
    </section>
  );
}
