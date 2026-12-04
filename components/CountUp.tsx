"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A number that counts up once when it first appears (1 s, ease-out), then simply follows `to`.
 * Under reduced motion it shows the final number straight away.
 */
export default function CountUp({ to, ms = 1000 }: { to: number; ms?: number }) {
  // Starts at 0 so the first paint doesn't flash the final number. Only ever rendered in the browser
  // (the hero shows "—" until the feed arrives), so there is no server/client mismatch.
  const [shown, setShown] = useState(0);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(to);
      return;
    }
    done.current = true;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setShown(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <span className="num">{shown}</span>;
}
