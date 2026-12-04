"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A number that counts up once when it first appears (1 s, ease-out), then simply follows `to`.
 * Under reduced motion it shows the final number straight away.
 */
export default function CountUp({ to, ms = 1000, animate = true }: { to: number; ms?: number; animate?: boolean }) {
  // animate=false when the number is in the server-rendered HTML: it must read right without JavaScript (and for
  // search engines), and counting from 0 after hydration would flash. Otherwise start at 0 and count up once.
  const [shown, setShown] = useState(animate ? 0 : to);
  const done = useRef(!animate);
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
