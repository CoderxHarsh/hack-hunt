"use client";

import { useCallback, useSyncExternalStore } from "react";
import { EMPTY, parseState, type TrackerState } from "@/lib/tracker";

const KEY = "hh:tracker";
/** Pre-tracker storage: plain id lists. Read once for migration, then removed. */
export const LEGACY_KEYS = { saved: "hh:saved", applied: "hh:applied" } as const;

let cache: TrackerState | null = null;
const listeners = new Set<() => void>();

function read(): TrackerState {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? parseState(JSON.parse(raw)) : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(next: TrackerState) {
  if (next === cache) return;
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked (private mode): keep working in memory for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  // Another tab changed the tracker: drop the cache and re-read.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** The tracker state plus an updater that takes a pure function from lib/tracker.ts. */
export function useTracker() {
  const state = useSyncExternalStore(subscribe, read, () => EMPTY);
  const update = useCallback((fn: (s: TrackerState) => TrackerState) => write(fn(read())), []);
  return [state, update] as const;
}

export function readLegacy(): { saved: string[]; applied: string[] } | null {
  try {
    const s = localStorage.getItem(LEGACY_KEYS.saved);
    const a = localStorage.getItem(LEGACY_KEYS.applied);
    if (!s && !a) return null;
    return { saved: s ? JSON.parse(s) : [], applied: a ? JSON.parse(a) : [] };
  } catch {
    return null;
  }
}

export function clearLegacy() {
  try {
    localStorage.removeItem(LEGACY_KEYS.saved);
    localStorage.removeItem(LEGACY_KEYS.applied);
  } catch {}
}
