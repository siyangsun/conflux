import { XMLParser } from "fast-xml-parser";
import type { Fetcher, Item, SourceState } from "./types.ts";

export const UA = `conflux-feed/1.0 (personal feed aggregator; +https://github.com/${process.env.GITHUB_REPOSITORY ?? "siyang/conflux"})`;
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false, parseAttributeValue: false });

export const parseXml = (xml: string): any => parser.parse(xml);
export const arr = <T>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
// Element text, whether the parser returned a string or an {#text, @_attr} object.
export const txt = (x: any): string => (x == null ? "" : typeof x === "object" ? String(x["#text"] ?? "") : String(x));
// Fills the fields most items leave empty; pass only what differs.
export const item = (i: Omit<Item, "kind" | "images" | "tags" | "visibility" | "meta"> & Partial<Pick<Item, "kind" | "images" | "tags" | "meta">>): Item =>
  ({ kind: "post", images: [], tags: [], visibility: "public", meta: {}, ...i });
// Content policy, in one place: long-form writing (Substack, Medium) is stored as a link plus teaser, never the essay or its images
// (the build fetches recent Substack posts in full for their pages: src/build/index.ts);
// a reblog or retweet keeps my own comment plus the original's text and photos, shown as "from @name". Are.na saves keep a hotlinked image on purpose.
export const teaser = (text: string) => text.slice(0, 300);
// Tumblr and RSS fill <title> with the start of the post text when no title was set (truncated with an ellipsis if long): keep only real titles.
export const realTitle = (title: string, text: string) =>
  title && !text.startsWith(title.replace(/(…|\.\.\.)$/, "")) ? title : undefined;
// A retweet or reblog: who it came from, shown as "from @name" (meta.account).
export const fromMeta = (name: string | undefined, url: string) => ({ reblog_from: name, account: name, account_url: url });
export const iso = (d: string) => new Date(d).toISOString();

// Once-a-day sources. Pushes never check, manual runs always do; scheduled runs check when the last check is 20+ hours old.
// Not a time-of-day window: GitHub delays and drops scheduled runs. 20 rather than 24 so checks don't drift later each day.
export const dueDaily = (prev: SourceState, event = process.env.GITHUB_EVENT_NAME, now = Date.now()) =>
  event !== "push" && (event !== "schedule" || !prev.checked_at || now - Date.parse(prev.checked_at) >= 20 * 3600_000);

// Conditional GET using stored ETag / Last-Modified; a 304 means nothing new.
export async function get(url: string, prev: SourceState) {
  const headers: Record<string, string> = { "user-agent": UA };
  if (prev.etag) headers["if-none-match"] = prev.etag;
  if (prev.last_modified) headers["if-modified-since"] = prev.last_modified;
  let res!: Response;
  for (let n = 1; n <= 3; n++) { // retry blips; 304 and 2xx are final
    res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.ok || res.status === 304 || n === 3) break;
    await new Promise((r) => setTimeout(r, n * 2000));
  }
  if (res.status === 304) return null;
  if (!res.ok) { // say who blocked us (Cloudflare headers and the start of the body), so a 403 can be diagnosed from the failure issue
    const who = ["server", "cf-mitigated", "cf-ray"].flatMap((h) => (res.headers.get(h) ? [`${h}=${res.headers.get(h)}`] : [])).join(" ");
    throw new Error(`${url} -> HTTP ${res.status}${who ? ` (${who})` : ""} ${(await res.text()).replace(/\s+/g, " ").slice(0, 120)}`.trim());
  }
  return {
    text: await res.text(),
    cache: { etag: res.headers.get("etag") ?? undefined, last_modified: res.headers.get("last-modified") ?? undefined },
  };
}

export const feedFetcher =
  (url: (cfg: Record<string, any>) => string, parse: (xml: string, now: string) => Item[]): Fetcher =>
  async (cfg, prev) => {
    const r = await get(url(cfg), prev);
    return r ? { items: parse(r.text, new Date().toISOString()), state: r.cache } : { items: [], state: {} };
  };

// Several feeds, one source: conditional GET per URL. Returns [url, xml] for the feeds that changed, plus the updated per-feed cache.
// A failing feed keeps its old cache and is reported in `error`; the others still come through.
export async function getEach(urls: string[], prev: SourceState) {
  const feeds = { ...prev.feeds };
  const results = await Promise.allSettled(urls.map(async (u) => {
    const r = await get(u, feeds[u] ?? {});
    if (r) feeds[u] = r.cache;
    return r && ([u, r.text] as const);
  }));
  const fresh = results.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
  const error = results.flatMap((r) => (r.status === "rejected" ? [String(r.reason?.message ?? r.reason)] : [])).join("; ");
  return { fresh, state: { feeds }, error: error || undefined };
}
