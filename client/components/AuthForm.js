"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";
import { safeNext } from "@/lib/watchlist";

const COPY = {
  login: {
    title: "Log in",
    line: "Pick up where you left off on your watchlist.",
    submit: "Log in",
    busy: "Logging in",
    toast: "Logged in",
    alt: { text: "New here?", link: "Sign up", href: "/signup" },
  },
  signup: {
    title: "Sign up",
    line: "Track what you're watching and what's next.",
    submit: "Create account",
    busy: "Creating account",
    toast: "Account created",
    alt: { text: "Already have an account?", link: "Log in", href: "/login" },
  },
};

const inputClass =
  "mt-1 block w-full rounded-sm border border-tone bg-ink-raised px-4 py-3 text-base text-paper focus-visible:outline-[var(--show)]";

export default function AuthForm({ mode }) {
  const copy = COPY[mode];
  const { user, loading, login, signup } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Already logged in (or just became so): go where the user was headed.
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function onSubmit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (mode === "login") await login(form.get("email"), form.get("password"));
      else await signup(form.get("name"), form.get("email"), form.get("password"));
      toast(copy.toast);
    } catch (err) {
      setError(
        err.status === 0
          ? "Couldn't reach the server. Check your connection and try again."
          : err.message,
      );
      setBusy(false);
    }
  }

  const altHref = next === "/" ? copy.alt.href : `${copy.alt.href}?next=${encodeURIComponent(next)}`;

  return (
    <div>
      <h1 className="font-display text-[28px] sm:text-[40px]">{copy.title}</h1>
      <p className="mt-2 text-muted">{copy.line}</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-5">
        {mode === "signup" && (
          <div>
            <label htmlFor="name">Name</label>
            <input id="name" name="name" type="text" autoComplete="name" required maxLength={50} className={inputClass} />
          </div>
        )}
        <div>
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className={inputClass} />
        </div>
        <div>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={mode === "signup" ? 8 : undefined}
            aria-describedby={mode === "signup" ? "password-hint" : undefined}
            className={inputClass}
          />
          {mode === "signup" && (
            <p id="password-hint" className="mt-1 text-sm text-muted">
              At least 8 characters.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="border-l-[3px] border-paper pl-3">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-sm bg-paper px-4 py-3 font-bold text-ink focus-visible:outline-[var(--show)] disabled:opacity-60"
        >
          {busy ? copy.busy : copy.submit}
        </button>
      </form>
      <p className="mt-6 text-muted">
        {copy.alt.text}{" "}
        <Link href={altHref} className="text-paper underline underline-offset-4">
          {copy.alt.link}
        </Link>
      </p>
    </div>
  );
}
