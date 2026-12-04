import { INR_PER_USD } from "./format";

// Names the site in every request so platforms can see who is reading their listings.
export const UA =
  "Mozilla/5.0 (compatible; HackHunt/1.0; +https://hack-hunt-nine.vercel.app/) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

/**
 * No `cache` option on purpose: "no-store" would force every page that reads the feed to render per request.
 * Freshness is handled by the feed memo (lib/aggregate.ts) and the page's `revalidate`.
 */
export async function getJSON<T = any>(url: string, timeoutMs = 15000): Promise<T> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.json() as Promise<T>;
}

export async function getText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
  return res.text();
}

/** Run async tasks with a concurrency limit. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Reads pages 2..N of a paginated API (page 1 is passed in), capped at `max`. A failed page doesn't fail the
 * source, but it is reported in `warnings`, as is hitting the cap, so the feed can say it is incomplete.
 */
export async function fetchPaged<R>(opts: {
  first: R;
  totalPages: number;
  max: number;
  concurrency: number;
  get: (page: number) => Promise<R>;
}): Promise<{ responses: R[]; warnings: string[] }> {
  const { first, totalPages, max, concurrency, get } = opts;
  const pages = Math.max(1, Math.min(max, totalPages || 1));
  const rest = await pool(
    Array.from({ length: pages - 1 }, (_, i) => i + 2),
    concurrency,
    (p) => get(p).then((r) => ({ ok: true as const, r }), () => ({ ok: false as const })),
  );
  const failed = rest.filter((x) => !x.ok).length;
  const warnings: string[] = [];
  if (failed) warnings.push(`${failed} of ${pages} pages didn’t load`);
  if (totalPages > max) warnings.push(`only the first ${max} of ${totalPages} pages were read`);
  return { responses: [first, ...rest.flatMap((x) => (x.ok ? [x.r] : []))], warnings };
}

export const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** Rough conversion to USD for sorting only. */
const RATES: Record<string, number> = {
  USD: 1, CAD: 0.72, AUD: 0.65, GBP: 1.27, EUR: 1.08, INR: 1 / INR_PER_USD, SGD: 0.74, JPY: 1 / 150, USDT: 1, USDC: 1,
};
/** undefined for a currency we have no rate for (never guess 1:1, that put ₩/¥ prizes at the top). */
export function toUSD(amount: number, currency: string): number | undefined {
  const rate = RATES[currency.toUpperCase()];
  return rate === undefined ? undefined : Math.round(amount * rate);
}

export function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

export function clean(s?: string | null): string | undefined {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t || undefined;
}

export function titleKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}
