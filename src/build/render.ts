import { config } from "../config.ts";
import type { Item, ItemType } from "../types.ts";
import { feedLinks } from "./feeds.ts";

export const { title: SITE, description: DESC, url: ORIGIN } = config.site;
export const BASE: string = process.env.BASE_PATH ?? config.site.base_path; // BASE_PATH="" for local preview
export const REPO = process.env.GITHUB_REPOSITORY ?? config.site.repo;
export const BUILT = new Date().toISOString();

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const slug = (id: string) => id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const permalink = (i: Item) => `${BASE}/p/${slug(i.id)}/`;
export const abs = (path: string) => ORIGIN + path;
// Everything that differs by source lives in SRC (below); the rest of this file never names a source.
// Only posts get a page of their own (/p/...), unless the source opts out. Reblogs and activity link out to their original; their permalink() is still their stable feed id.
export const hasPage = (i: Item) => i.kind === "post" && SRC[i.source]?.page !== false;
// Item text without display markup (Last.fm digests store **Artist**), for feeds and link previews.
export const flat = (i: Item) => i.text.replace(/\*\*(.+?)\*\*/g, "$1");
// One line of text cut at a word boundary, with "…" when anything was dropped.
export const clip = (text: string, n: number) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n).replace(/\s\S*$/, "") + "…";
};
export const title = (i: Item) => i.title || clip(i.text, 80) || i.id;
// Only http(s) links are rendered as hrefs (no javascript: URLs from feed data).
const safe = (u: string) => (/^https?:\/\//i.test(u) ? u : "#");
// The post on its source: usually url (the title's link), unless the fetcher recorded a separate one (meta.post_url).
const original = (i: Item) => String(i.meta.post_url ?? i.url);
// Where an item's date, and its feed entry, should point.
export const entryUrl = (i: Item) => (hasPage(i) ? abs(permalink(i)) : safe(original(i)) !== "#" ? original(i) : abs(BASE + "/"));
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
// Bare http(s) URLs become links (text is escaped first, so a URL can't break out of the attribute); trailing punctuation stays outside the link.
// Where a source has its own @mentions and #hashtags, they link out too (SRC.mention / SRC.hashtag); others use those characters differently, so they're left alone.
const linkify = (h: string, source: string) =>
  h.replace(/https?:\/\/(?:(?!&#(?:34|39|60|62);)[^\s<])+|(?<![\w@])@(\w{1,15})|(?<![\w&#])#((?=[\p{N}_]*\p{L})[\p{L}\p{N}_]+)/gu, (m, user, tag) => {
    if (user || tag) {
      const href = user ? SRC[source]?.mention?.(user) : SRC[source]?.hashtag?.(tag);
      return href ? `<a href="${href}" rel="noopener">${m}</a>` : m;
    }
    const trail = m.match(/[.,:!?)\]]+$/)?.[0] ?? "", url = m.slice(0, m.length - trail.length);
    return `<a href="${url}" rel="noopener">${url}</a>${trail}`;
  });
export const paragraphs = (t: string, source = "") => t.split(/\n{2,}/).filter(Boolean).map((p) => `<p>${linkify(esc(p), source).replace(/\n/g, "<br>")}</p>`).join("");

// YouTube: click-to-load. The poster is derived from the video id (nothing stored); the iframe replaces it on click (see site/site.js).
// SoundCloud: the compact player, lazy-loaded; click-to-load for liked tracks (reblogs), which come in the thousands. Both ids are checked so stored data can't inject an arbitrary iframe.
const YT = /^[\w-]{11}$/, SC = /^https:\/\/w\.soundcloud\.com\/player\/\?/;
const soundcloudSrc = (id: string) => `${id}${id.includes("visual=") ? "" : "&visual=false"}&hide_related=true&show_comments=false`;
function embed(e: NonNullable<Item["embed"]>, click = false): string {
  if (e.provider === "youtube" && YT.test(e.id))
    return `<button class="embed" data-src="https://www.youtube-nocookie.com/embed/${e.id}?autoplay=1" data-h="315" aria-label="Play"><img src="https://i.ytimg.com/vi/${e.id}/hqdefault.jpg" loading="lazy" alt=""><span>▶</span></button>`;
  if (e.provider === "soundcloud" && SC.test(e.id)) {
    const src = soundcloudSrc(e.id);
    if (click) return `<button class="embed sc" data-src="${esc(src)}&auto_play=true" data-h="166">▶ play</button>`;
    return `<iframe class="embed" src="${esc(src)}" height="${src.includes("visual=true") ? 300 : 166}" loading="lazy" allow="autoplay; encrypted-media" title="SoundCloud player"></iframe>`;
  }
  return "";
}
const img = (u: string, alt: string) => `<img src="${esc(u)}" loading="lazy" alt="${esc(alt)}" onerror="this.remove()">`;

const siteUpdate = (i: Item) => {
  const pages = (i.meta.pages as { title: string; url: string; status: string }[] | undefined) ?? [];
  return `<ul>${pages.map((p) => `<li><a href="${esc(safe(p.url))}" rel="noopener">${esc(p.title)}</a> <span class="meta">${p.status === "added" ? "new" : "updated"}</span></li>`).join("")}</ul>`;
};
const commits = (i: Item) => {
  const repos = (i.meta.repos as { name: string; url: string; count: number }[] | undefined) ?? [];
  return `<ul>${repos.map((r) => `<li><a href="${esc(safe(r.url))}" rel="noopener">${esc(r.name)}</a> <span class="meta">${r.count}</span></li>`).join("")}</ul>`;
};
// A Last.fm day rollup: one entry per artist ("**Artist** (3)" plus "- Song" lines). More than a few artists start collapsed behind "show N artists",
// and an artist with more than a few songs folds the rest behind "show N more"; both toggle back with "hide".
const FEW = 3;
const fold = (show: string, inner: string) => `<details class="fold"><summary class="meta"><span class="s">${show}</span><span class="h">hide</span></summary>${inner}</details>`;
const artist = (e: string) => {
  const [head, ...songs] = e.split("\n");
  const li = (l: string) => `<li>${esc(l.slice(2))}</li>`;
  const list = songs.length > FEW ? `<ul>${songs.slice(0, FEW).map(li).join("")}</ul>${fold(`show ${songs.length - FEW} more`, `<ul>${songs.slice(FEW).map(li).join("")}</ul>`)}` : songs.length ? `<ul>${songs.map(li).join("")}</ul>` : "";
  return `<p>${esc(head).replace(/\*\*(.+?)\*\*/, "<strong>$1</strong>")}</p>${list}`;
};
const plays = (i: Item) => {
  const entries = i.text.split(/\n(?!- )/), html = entries.map(artist).join("");
  return entries.length > FEW ? fold(`show ${entries.length} artists`, html) : html;
};
const plain = (i: Item) => SRC[i.source]?.body?.(i) ?? paragraphs(i.text, i.source);
// Record<ItemType, ...>: adding a type to ItemType without a renderer is a type error.
const BODY: Record<ItemType, (i: Item) => string> = { post: plain, video: plain, audio: plain, block: plain, "site-update": siteUpdate, repo: plain, commits, page: plain, channel: plain };

const dateLink = (i: Item) => {
  const t = `<time datetime="${i.published_at}">${when(i.published_at)}</time>`;
  const url = original(i);
  return hasPage(i) ? `<a href="${permalink(i)}">${t}</a>` : safe(url) !== "#" ? `<a href="${esc(url)}" rel="noopener">${t}</a>` : t;
};

// A reblog from a source with a `noun` also gets its own browse row and page, named for it ("soundcloud likes").
const reblogRow = (i: Item) => (i.kind === "reblog" && SRC[i.source]?.noun ? `${i.source} ${SRC[i.source].noun}` : undefined);
export const sourcePage = (i: Item) => slug(reblogRow(i) ?? i.source);
// The browse rows an item is listed under. `split` sources keep those reblogs out of their own row, which then holds only my posts.
export const sourceRows = (i: Item) => {
  const row = reblogRow(i);
  return !row ? [i.source] : SRC[i.source].split ? [row] : [i.source, row];
};

// What happened, as a lead-in for the meta line; `s` is the linked source name.
export const lead = (i: Item, s: string) =>
  i.type === "repo" ? `created a new repo on ${s}`
  : i.type === "channel" ? `created a new channel on ${s}`
  : i.type === "page" ? `added a page to ${s}`
  : i.type === "commits" ? `committed on ${s}`
  : i.type === "site-update" ? `${i.title?.startsWith("added") ? "added to" : "updated"} ${s}`
  : i.type === "video" ? `posted a video to ${s}`
  : SRC[i.source]?.lead?.(i, s) ?? (i.kind === "reblog" ? `reblogged on ${s}` : `posted to ${s}`);

// Liked, favourited or reposted work: "by @artist" (retweets and reblogs: "from @name") under the title (meta.account, meta.account_url) instead of "via @artist" in the top line.
const by = (i: Item, word = "by") => `<p class="meta">${word} <a href="${esc(safe(String(i.meta.account_url)))}" rel="noopener">@${esc(String(i.meta.account))}</a></p>`;
// "via @name": the profile or publication posted to, when the fetcher recorded one (meta.account, meta.account_url).
const via = (i: Item) => {
  if (i.kind === "reblog" && SRC[i.source]?.byline) return ""; // shown under the title instead
  const { account, account_url } = i.meta as { account?: string; account_url?: string };
  return account ? ` via ${account_url ? `<a href="${esc(safe(account_url))}" rel="noopener">@${esc(account)}</a>` : `@${esc(account)}`}` : "";
};

// Per-source presentation, all optional. page: false = no /p/ page, the date links straight to the original. mention/hashtag: link builders.
// body: own renderer (undefined falls through to plain text). lead: the verb in the meta line (undefined falls through). preview: cap link-preview size.
// search: false = keep the text out of site search. noun, split: see sourceRows. byline: reblogs name their author under the title (the body calls by()).
type View = {
  page?: false;
  mention?: (user: string) => string;
  hashtag?: (tag: string) => string;
  body?: (i: Item) => string | undefined;
  lead?: (i: Item, s: string) => string | undefined;
  preview?: (i: Item) => boolean;
  search?: (i: Item) => boolean;
  noun?: string;
  split?: true;
  byline?: true;
};
const SRC: Record<string, View> = {
  x: {
    noun: "retweets",
    byline: true,
    page: false, // tweets are just text and a link
    mention: (u) => `https://x.com/${u}`,
    hashtag: (t) => `https://x.com/hashtag/${encodeURIComponent(t)}`,
    body: (i) => (i.kind === "reblog" ? by(i, "from") + paragraphs(i.text, i.source) : undefined),
    lead: (i, s) => (i.kind === "reblog" ? `retweeted on ${s}` : i.meta.reply_to && i.url.includes(`/${i.meta.reply_to}/status/`) ? `posted in a thread on ${s}` : undefined), // a reply to myself
  },
  bluesky: { page: false },
  lastfm: {
    noun: "loved",
    body: (i) => (i.kind === "activity" ? plays(i) : undefined),
    lead: (i, s) => (i.kind === "activity" ? `listened on ${s}` : `loved on ${s}`),
    search: (i) => i.kind !== "activity", // the per-day artist/song lists would fill the results with rollups
  },
  arena: {
    lead: (i, s) => (i.kind === "reblog" ? `${i.meta.own ? "posted" : "saved"} to ${s}` : undefined),
    preview: (i) => i.meta.block_type !== "Image", // Image blocks stay full size
  },
  soundcloud: { // likes are stored as reblogs: "liked on soundcloud", with the artist under the title instead of "via @artist"
    noun: "likes",
    split: true,
    byline: true,
    lead: (i, s) => (i.kind === "reblog" ? `liked on ${s}` : undefined),
    body: (i) => (i.kind === "reblog" ? by(i) : undefined),
  },
  tumblr: {
    noun: "reblogs",
    byline: true,
    body: (i) => (i.kind === "reblog" ? by(i, "from") + paragraphs(i.text, i.source) : undefined),
  },
  synesthesia: { page: false }, // the note has its own page on synesthesia.club (meta.post_url)
  manual: { lead: () => "posted", preview: () => true }, // OpenGraph unfurls
};
export const searchText = (i: Item) => `${i.title ?? ""} ${SRC[i.source]?.search?.(i) === false ? "" : i.text} ${i.tags.join(" ")} ${i.meta.account ?? ""} ${i.meta.reblog_from ?? ""}`.toLowerCase(); // account: the artist or publication; reblog_from: who I reblogged

export function renderItem(i: Item): string {
  const media = (i.embed && embed(i.embed, i.kind === "reblog")) || i.images.map((u) => img(u, i.title || i.text ? "" : `image from ${i.source}`)).join(""); // only a bare picture needs a description
  const clip = i.meta.clip === "video" || i.meta.clip === "gif" ? `<p class="meta"><a href="${esc(safe(i.url))}" rel="noopener">▶ ${i.meta.clip} (watch on ${esc(i.source)})</a></p>` : "";
  const linked = i.tags.filter(slug); // symbol-only tags slug to "" and get no page
  const tags = linked.length ? `<p class="tags">${linked.map((t) => `<a href="${BASE}/tag/${slug(t)}/">#${esc(t)}</a>`).join(" ")}</p>` : "";
  const ch = i.meta.channel as { title: string; url: string } | undefined;
  // Link previews are capped by the stylesheet: manual posts (OpenGraph unfurl) and Are.na Link/Embed/Attachment blocks. Are.na Image blocks stay full size.
  const preview = SRC[i.source]?.preview?.(i);
  return `<article${preview ? ' class="preview"' : ""}>
<div class="meta">${lead(i, `<a href="${BASE}/source/${sourcePage(i)}/">${esc(i.source)}</a>`)}${via(i)} · ${dateLink(i)}${hasPage(i) && i.url && !i.title ? ` · <a href="${esc(safe(i.url))}" rel="noopener">original</a>` : ""}${ch ? ` · in <a href="${esc(safe(ch.url))}" rel="noopener">${esc(ch.title)}</a>` : ""}</div>
${i.title ? `<h2>${i.url ? `<a href="${esc(safe(i.url))}" rel="noopener">${esc(i.title)}</a>` : esc(i.title)}</h2>` : ""}${BODY[i.type](i)}${media}${clip}${media && i.url ? `<p class="meta url"><a href="${esc(safe(i.url))}" rel="noopener">${esc(i.url)}</a></p>` : ""}${tags}
</article>`;
}

export function page(pageTitle: string, body: string, head = ""): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(pageTitle)}</title><link rel="icon" href="data:,"><link rel="stylesheet" href="${BASE}/style.css">
<script>try{localStorage.textonly&&document.documentElement.classList.add("text")}catch(e){}</script>
${feedLinks("/")}${head}</head>
<body><header><h1><a href="${BASE}/">${esc(SITE)}</a></h1><a href="#" id="textonly">text only</a>
<nav><a href="${BASE}/">posts</a> · <a href="${BASE}/reblogs/">reblogs</a> · <a href="${BASE}/all/">all activity</a> · <a href="${BASE}/search/">search</a> · <a href="${BASE}/today/">on this day</a> · <a href="${BASE}/archive/">archive</a> · <a href="${BASE}/browse/">browse</a> · <a href="${BASE}/feed.xml">feed</a> · <span id="checked" data-built="${BUILT}" data-repo="${esc(REPO)}"></span></nav></header>
<main>${body}</main><script src="${BASE}/site.js" defer></script></body></html>`;
}
