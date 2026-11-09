import Link from "next/link";

// A titled row of poster cards: horizontal scroll with snap, plain title,
// and a text link ("See all") instead of an arrow.
export default function Carousel({ title, seeAllHref, children }) {
  const id = `row-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {seeAllHref && (
          <Link href={seeAllHref} className="text-sm text-muted underline underline-offset-4 hover:text-paper">
            See all
          </Link>
        )}
      </div>
      <div className="-mx-4 flex snap-x snap-proximity scroll-px-4 gap-4 overflow-x-auto px-4 pb-3 [&>*]:snap-start">
        {children}
      </div>
    </section>
  );
}
