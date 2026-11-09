import Link from "next/link";

// A titled row of poster cards: horizontal scroll with snap, plain title,
// and a text link ("See all") instead of an arrow. The header sits in the
// centred content column; the scroll strip runs to the viewport's right edge
// while its first card lines up with the header (see .row-scroll).
export default function Carousel({ title, seeAllHref, children }) {
  const id = `row-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="py-6">
      <div className="mx-auto mb-3 flex max-w-6xl items-baseline justify-between gap-4 px-4">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {seeAllHref && (
          <Link href={seeAllHref} className="text-sm text-muted underline underline-offset-4 hover:text-paper">
            See all
          </Link>
        )}
      </div>
      <div className="row-scroll flex snap-x snap-proximity gap-4 overflow-x-auto pb-3 [&>*]:snap-start">
        {children}
      </div>
    </section>
  );
}
