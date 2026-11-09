import Link from "next/link";

const links = [
  { href: "/search", label: "Search" },
  { href: "/schedule", label: "Schedule" },
  { href: "/profile", label: "Profile" },
];

export default function Navbar() {
  return (
    <header className="border-b border-tone">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3"
      >
        <Link href="/" className="font-display text-xl text-paper">
          Anime
        </Link>
        <ul className="flex items-center gap-5 text-sm font-medium">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="text-muted hover:text-paper">
                {l.label}
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/login"
              className="rounded-sm bg-paper px-3 py-1.5 font-bold text-ink"
            >
              Log in
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
