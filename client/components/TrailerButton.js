"use client";

import { useState } from "react";

// Trailers are YouTube embeds using the ID AniList gives us. The iframe is only
// added when the user asks for it.
export default function TrailerButton({ youtubeId, title }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="rounded-sm border border-tone px-4 py-2 font-bold text-paper hover:border-paper"
      >
        {open ? "Hide trailer" : "Watch trailer"}
      </button>
      {open && (
        <div className="basis-full">
          <div className="aspect-video w-full max-w-3xl overflow-hidden rounded-[4px] border border-tone">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?autoplay=1`}
              title={`Trailer for ${title}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="size-full"
            />
          </div>
        </div>
      )}
    </>
  );
}
