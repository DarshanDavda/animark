"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";

// Right-hand side of the navbar: "Log in" when logged out, the user's name
// and "Log out" when logged in.
export default function NavAuth() {
  const { user, loading, logout } = useAuth();
  const toast = useToast();
  const pathname = usePathname();

  if (loading) return <li aria-hidden="true" className="h-8 w-16" />;

  if (!user) {
    // The page itself is the login form.
    if (pathname === "/login" || pathname === "/signup") return null;
    return (
      <li>
        <Link href="/login" className="rounded-sm bg-paper px-3 py-1.5 font-bold text-ink">
          Log in
        </Link>
      </li>
    );
  }

  return (
    <>
      <li className="min-w-0">
        <Link href="/profile" className="block max-w-[9rem] truncate text-paper hover:underline" title={user.email}>
          {user.name}
        </Link>
      </li>
      <li>
        <button
          type="button"
          onClick={async () => {
            await logout();
            toast("Logged out");
          }}
          className="rounded-sm border border-tone px-3 py-1.5 font-bold text-paper hover:border-paper"
        >
          Log out
        </button>
      </li>
    </>
  );
}
