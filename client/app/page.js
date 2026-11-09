import Screentone from "@/components/Screentone";

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-[28px] sm:text-[40px]">This season</h1>
      <p className="mt-2 text-muted">
        The season spread arrives in phase 2.
      </p>
      <Screentone className="mt-6 h-48 rounded-sm border border-tone" role="img" aria-label="Placeholder for the season spread" />
    </div>
  );
}
