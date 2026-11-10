"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { useToast } from "@/components/Toaster";

const itemClass = "block w-full px-4 py-2 text-left hover:bg-ink focus-visible:bg-ink";

// Right-hand side of the navbar: "Log in" when logged out, otherwise an avatar button that opens a small
// account menu (name, Profile, Log out). Keyboard: Enter, Space or the arrow keys open it, Up/Down/Home/End
// move between items, Escape closes it and returns focus to the button.
export default function NavAuth() {
  const { user, loading, logout } = useAuth();
  const toast = useToast();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);
  const focusOnOpen = useRef(null); // which item to focus when the menu opens from the keyboard

  // Close on a click elsewhere.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !wrapRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // Opened from the keyboard: move focus into the menu.
  useEffect(() => {
    if (!open || focusOnOpen.current === null) return;
    const items = itemRefs.current.filter(Boolean);
    items[focusOnOpen.current === "last" ? items.length - 1 : 0]?.focus();
    focusOnOpen.current = null;
  }, [open]);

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

  const close = (refocus) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  function onButtonKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusOnOpen.current = e.key === "ArrowUp" ? "last" : "first";
      if (open) itemRefs.current.filter(Boolean)[e.key === "ArrowUp" ? itemRefs.current.length - 1 : 0]?.focus();
      else setOpen(true);
    } else if (e.key === "Escape" && open) {
      close(true);
    }
  }

  function onMenuKey(e) {
    const items = itemRefs.current.filter(Boolean);
    const i = items.indexOf(document.activeElement);
    const go = (n) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") setOpen(false);
  }

  return (
    <li ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Account menu for ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={(e) => {
          // detail is 0 for a keyboard "click" (Enter or Space): then focus the first item.
          if (!open && e.detail === 0) focusOnOpen.current = "first";
          setOpen((v) => !v);
        }}
        onKeyDown={onButtonKey}
        className="block rounded-sm"
      >
        <Avatar name={user.name} image={user.avatar} />
      </button>

      {open && (
        <ul
          id="account-menu"
          role="menu"
          aria-label={`Account menu for ${user.name}`}
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-30 mt-2 w-56 rounded-sm border border-tone bg-ink-raised py-1 text-base"
        >
          <li role="presentation" className="border-b border-tone px-4 pb-2 pt-1">
            <p className="truncate font-bold">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </li>
          <li role="none">
            <Link
              ref={(el) => (itemRefs.current[0] = el)}
              role="menuitem"
              tabIndex={-1}
              href="/profile"
              onClick={() => close(false)}
              className={itemClass}
            >
              Profile
            </Link>
          </li>
          <li role="none">
            <button
              ref={(el) => (itemRefs.current[1] = el)}
              role="menuitem"
              tabIndex={-1}
              type="button"
              onClick={async () => {
                close(false);
                await logout();
                toast("Logged out");
              }}
              className={itemClass}
            >
              Log out
            </button>
          </li>
        </ul>
      )}
    </li>
  );
}
