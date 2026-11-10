import Link from "next/link";
import Screentone from "@/components/Screentone";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-[28px] sm:text-[40px]">Page not found</h1>
      <Screentone className="mt-6 rounded-[4px] border border-tone px-4 py-10">
        <p className="max-w-[68ch] bg-ink px-3 py-1">
          This page doesn&apos;t exist, or the show or episode isn&apos;t available. Check the address, or search for a show.
        </p>
      </Screentone>
      <p className="mt-6 flex gap-6">
        <Link href="/search" className="text-paper underline underline-offset-4">
          Search shows
        </Link>
        <Link href="/" className="text-paper underline underline-offset-4">
          Home
        </Link>
      </p>
    </div>
  );
}
