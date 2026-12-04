"use client";

import { useEffect, useState } from "react";

/**
 * Current time, refreshed every minute and when the tab comes back, so countdowns tick and closed events drop out.
 * `initial`: the time the server rendered the page. The first render (server and hydration) uses it so both produce
 * the same HTML; the real clock takes over right after hydration.
 */
export function useNow(initial?: number, intervalMs = 60_000) {
  const [now, setNow] = useState(() => initial ?? Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    if (initial !== undefined) tick();
    const id = setInterval(tick, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial, intervalMs]);
  return now;
}
