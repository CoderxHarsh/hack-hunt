"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTracker } from "./useTracker";

export default function SiteNav() {
  const path = usePathname();
  const [tracker] = useTracker();
  const n = Object.keys(tracker.items).length;
  return (
    <header className="nav">
      <div className="nav__in">
        <Link className="brand" href="/" aria-label="HackHunt home">
          <span className="brand__mark" aria-hidden>
            <svg viewBox="0 0 32 32">
              <path d="M9 8v16M23 8v16M9 16h14" />
            </svg>
          </span>
          <span className="brand__word">HackHunt</span>
        </Link>
        <nav aria-label="Main">
          <Link href="/" className="nav__link" aria-current={path === "/" ? "page" : undefined}>
            Explore
          </Link>
          <Link href="/companies" className="nav__link" aria-current={path === "/companies" ? "page" : undefined}>
            Companies
          </Link>
          <Link href="/tracker" className="nav__link" aria-current={path === "/tracker" ? "page" : undefined}>
            <span className="nav__long">My applications</span>
            <span className="nav__short">Tracker</span>
            {n > 0 && <span className="nav__count">{n}</span>}
          </Link>
        </nav>
      </div>
    </header>
  );
}
