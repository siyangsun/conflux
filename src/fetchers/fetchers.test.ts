import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText, imagesOf } from "../text.ts";
import * as substack from "./substack.ts";
import * as tumblr from "./tumblr.ts";
import * as soundcloud from "./soundcloud.ts";
import * as rss from "./rss.ts";
import { dueDaily } from "../feed.ts";
import * as youtube from "./youtube.ts";
import * as synesthesia from "./synesthesia.ts";

const NOW = "2026-10-28T00:00:00Z";

test("htmlToText strips tags, keeps paragraphs, decodes entities", () => {
  assert.equal(htmlToText("<p>a &amp; b</p><p>c<br>d &lt;i&gt;</p>"), "a & b\n\nc\nd <i>");
});

test("substack: slug id, teaser only (not the essay body)", () => {
  const xml = `<rss><channel><item><title>Hi</title><link>https://sump.substack.com/p/hello-world</link>
  <guid isPermaLink="false">999</guid><pubDate>Tue, 27 Oct 2026 22:45:00 GMT</pubDate>
  <description>short</description><content:encoded><![CDATA[<p>Full body</p>]]></content:encoded>
  <enclosure url="https://img/x.jpg" type="image/jpeg"/></item></channel></rss>`;
  const [i] = substack.parse(xml, NOW, "sump");
  assert.equal(i.id, "substack:sump:hello-world");
  assert.deepEqual(i.meta, { account: "sump", account_url: "https://sump.substack.com" });
  assert.equal(i.text, "short");
  assert.equal(i.url, "https://sump.substack.com/p/hello-world");
  assert.equal(i.published_at, "2026-10-27T22:45:00.000Z");
  assert.deepEqual(i.images, []);
});

const tumblrXml = `<rss><channel>
<item><title>A real title</title><guid>https://me.tumblr.com/post/111</guid><link>https://me.tumblr.com/post/111</link>
<pubDate>Tue, 27 Oct 2026 20:00:00 GMT</pubDate><description>&lt;p&gt;my post body&lt;/p&gt;&lt;img src="https://i/1.jpg"&gt;</description><category>art</category></item>
<item><title>x</title><guid>https://me.tumblr.com/post/222</guid><link>https://me.tumblr.com/post/222</link>
<pubDate>Tue, 27 Oct 2026 21:00:00 GMT</pubDate><description>&lt;p&gt;&lt;a class="tumblr_blog" href="https://o.tumblr.com"&gt;orig&lt;/a&gt;:&lt;/p&gt;&lt;blockquote&gt;&lt;p&gt;THEIR TEXT&lt;/p&gt;&lt;img src="https://i/2.jpg"&gt;&lt;/blockquote&gt;&lt;p&gt;my comment&lt;/p&gt;</description></item>
</channel></rss>`;

test("tumblr: own post keeps images, title and tags", () => {
  const [own] = tumblr.parse(tumblrXml, NOW);
  assert.equal(own.id, "tumblr:111");
  assert.equal(own.title, "A real title");
  assert.deepEqual(own.images, ["https://i/1.jpg"]);
  assert.deepEqual(own.tags, ["art"]);
});

test("tumblr: reblog keeps my comment, then the reblogged text and images", () => {
  const [, re] = tumblr.parse(tumblrXml, NOW);
  assert.equal(re.text, "my comment\n\nTHEIR TEXT");
  assert.deepEqual(re.images, ["https://i/2.jpg"]);
  assert.deepEqual([re.kind, re.meta], ["reblog", { reblog_from: "orig", account: "orig", account_url: "https://orig.tumblr.com" }]);
  assert.equal(tumblr.parse(tumblrXml, NOW)[0].kind, "post");
});

test("tumblr API: own post keeps original images; reblog adds the reblogged text and images", () => {
  const base = { post_url: "https://me.tumblr.com/post/1", timestamp: 1782000000, tags: ["art"] };
  const [own, re, bare, textPost] = tumblr.parseApi([
    { ...base, id_string: "1", caption: "<p>my sketch</p>", photos: [{ original_size: { url: "https://i/big.png" } }] },
    { ...base, id_string: "2", reblogged_from_name: "orig", reblog: { comment: "<p>so good</p>", tree_html: '<p><a href="https://o.tumblr.com/post/1" class="tumblr_blog">o</a>:</p><blockquote><p>THEIR TEXT</p></blockquote>' }, photos: [{ original_size: { url: "https://i/theirs.png" } }] },
    { ...base, id_string: "3", reblogged_from_name: "orig", reblog: { comment: "" } },
    { ...base, id_string: "4", type: "text", body: '<figure><img src="https://i/s640.png" srcset="https://i/s100.png 100w, https://i/s640.png 640w"></figure>' },
  ], NOW);
  assert.deepEqual([own.id, own.text, own.images, own.kind], ["tumblr:1", "my sketch", ["https://i/big.png"], "post"]);
  assert.deepEqual([re.text, re.images, re.kind, re.meta.reblog_from], ["so good\n\nTHEIR TEXT", ["https://i/theirs.png"], "reblog", "orig"]);
  assert.equal(bare.text, "");
  assert.deepEqual(textPost.images, ["https://i/s640.png"]);
});

test("youtube: embed, thumbnail, alternate link", () => {
  const xml = `<feed xmlns:yt="y" xmlns:media="m"><entry><yt:videoId>abc123</yt:videoId><title>Vid</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=abc123"/><published>2026-10-27T10:00:00+00:00</published>
  <media:group><media:thumbnail url="https://t/x.jpg"/><media:description>desc</media:description></media:group></entry></feed>`;
  const [v] = youtube.parse(xml, NOW);
  assert.deepEqual([v.id, v.type, v.embed, v.images, v.text], ["youtube:abc123", "video", { provider: "youtube", id: "abc123" }, [], "desc"]);
});

import * as arena from "./arena.ts";
import { sinceCursor } from "./arena.ts";
import * as x from "./x.ts";

const blk = (id: number, over: object = {}) => ({
  id, type: "Image", title: "t", visibility: "public", state: "available", image: { src: "https://img/a.jpg" },
  description: { plain: "d" }, source: { url: "https://src/" },
  connection: { id: id * 10, connected_at: "2026-10-27T10:00:00Z", connected_by: { id: 7 } }, ...over,
});

test("arena: only my public available connections, one item per connection", () => {
  const ch = { title: "Chan", slug: "chan", owner: { slug: "me" } };
  const items = arena.parse([
    blk(1),
    blk(2, { visibility: "private" }),
    blk(3, { connection: { id: 30, connected_at: "2026-10-27T10:00:00Z", connected_by: { id: 99 } } }),
    blk(4, { state: "processing" }),
  ], ch, 7, NOW);
  assert.deepEqual(items.map((i) => i.id), ["arena:10"]);
  assert.equal(items[0].url, "https://www.are.na/block/1");
  assert.deepEqual(items[0].meta.channel, { title: "Chan", url: "https://www.are.na/me/chan" });
  assert.deepEqual(items[0].images, ["https://img/a.jpg"]);
  assert.equal(items[0].meta.own, undefined);
  assert.equal(arena.parse([blk(5, { user: { id: 7 } })], ch, 7, NOW)[0].meta.own, true);
});

test("x: photo urls resolved from includes, url built from handle", () => {
  const [p] = x.parse({
    data: [{ id: "55", text: "hi", created_at: "2026-10-27T10:00:00.000Z", attachments: { media_keys: ["k1", "k2"] } }],
    includes: { media: [{ media_key: "k1", type: "photo", url: "https://p/1.jpg" }, { media_key: "k2", type: "video" }] },
  }, "me", NOW);
  assert.deepEqual([p.id, p.url, p.images], ["x:55", "https://x.com/me/status/55", ["https://p/1.jpg"]]);
  const [a, b] = x.parse({ data: [{ id: "1", text: "root", created_at: "2026-10-27T10:00:00.000Z" }, { id: "2", text: "next", created_at: "2026-10-27T10:01:00.000Z", in_reply_to_user_id: "9" }] }, "me", NOW);
  assert.equal(x.expand("see https://t.co/a and https://t.co/p", [{ url: "https://t.co/a", expanded_url: "https://example.com" }, { url: "https://t.co/p", expanded_url: "https://x.com/me/status/1/photo/1", media_key: "k" }]), "see https://example.com and");
  assert.deepEqual([a.meta, b.meta], [{}, { reply_to: "me" }]); // a reply that gets through the query is a reply to myself
  const [rt] = x.parse({ data: [{ id: "9", text: "RT @bob: hi", created_at: "2026-10-27T10:00:00.000Z", referenced_tweets: [{ type: "retweeted", id: "8" }] }] }, "me", NOW);
  assert.deepEqual([rt.kind, rt.text, rt.meta.reblog_from], ["reblog", "hi", "bob"]); // no expansion: the RT text minus its prefix
  const [full] = x.parse({ data: [{ id: "9", text: "RT @bob: the original, cut off…", created_at: "2026-10-27T10:00:00.000Z", referenced_tweets: [{ type: "retweeted", id: "8" }] }],
    includes: { tweets: [{ id: "8", text: "the original, in full https://t.co/a", entities: { urls: [{ url: "https://t.co/a", expanded_url: "https://example.com" }] }, attachments: { media_keys: ["k"] } }], media: [{ media_key: "k", type: "photo", url: "https://p/1.jpg" }] } }, "me", NOW);
  assert.deepEqual([full.text, full.images, full.meta.account], ["the original, in full https://example.com", ["https://p/1.jpg"], "bob"]);
});

import { diff, fromHistory } from "./quartz.ts";
import { shouldBeOpen } from "../issues.ts";

const pg = (slug: string, content: string) => ({ slug, title: slug.toUpperCase(), content, links: [], tags: [] });
const cfg = { site_url: "https://q.example/c" };

test("quartz: first run baselines silently; later diffs report added/updated pages only", () => {
  const idx1 = { a: pg("a", "one"), b: pg("b", "two") };
  const first = diff(idx1, undefined, cfg, NOW);
  assert.equal(first.items.length, 0);
  assert.deepEqual(Object.keys(first.hashes), ["a", "b"]);
  assert.equal(diff(idx1, first.hashes, cfg, NOW).items.length, 0);

  const one = diff({ a: pg("a", "CHANGED"), b: idx1.b }, first.hashes, cfg, NOW).items[0];
  assert.deepEqual([one.title, one.url], ["updated 1 page", "https://q.example/c/a"]);

  // A new page is its own post; only edits go in the activity digest.
  const both = diff({ a: pg("a", "CHANGED"), b: idx1.b, c: pg("c", "new") }, first.hashes, cfg, NOW).items;
  assert.deepEqual(both.map((i) => [i.id, i.kind, i.type, i.title]), [["quartz:page:c", "post", "page", "C"], [both[1].id, "activity", "site-update", "updated 1 page"]]);
  assert.equal(both[0].url, "https://q.example/c/c");
  const onlyNew = diff({ ...idx1, c: pg("c", "new") }, first.hashes, cfg, NOW).items;
  assert.deepEqual(onlyNew.map((i) => i.id), ["quartz:page:c"]);
});

test("issues: open only after 24h of failing", () => {
  const now = Date.parse("2026-10-28T12:00:00Z");
  assert.equal(shouldBeOpen({ failing_since: "2026-10-27T11:00:00Z" }, now), true);
  assert.equal(shouldBeOpen({ failing_since: "2026-10-28T00:00:00Z" }, now), false);
  assert.equal(shouldBeOpen({ failing_since: null }, now), false);
});

test("soundcloud: track id, player embed, empty filler items skipped", () => {
  const xml = `<rss><channel><item><guid isPermaLink="false">tag:soundcloud,2010:tracks/123</guid><title>demo</title>
  <pubDate>Sun, 26 Apr 2026 14:50:54 +0000</pubDate><link>https://soundcloud.com/me/demo</link>
  <description>demo by me</description><itunes:image href="https://i/art.jpg"/></item><item></item></channel></rss>`;
  const items = soundcloud.parse(xml, NOW);
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].id, items[0].type, items[0].text, items[0].images], ["soundcloud:123", "audio", "", []]);
  assert.deepEqual(items[0].meta, { account: "me", account_url: "https://soundcloud.com/me" });
  assert.equal(items[0].embed!.id, "https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fme%2Fdemo");
});

test("soundcloud: a like becomes a reblog dated when I liked it", () => {
  const track = { kind: "track", public: true, id: 7, title: "t", permalink_url: "https://soundcloud.com/them/t", created_at: "2013-05-14T20:19:41Z" };
  const [i, ...rest] = soundcloud.parseLikes([{ created_at: "2026-11-25T15:46:20Z", track }, { created_at: "2026-11-24T00:00:00Z", track: null }], NOW);
  assert.deepEqual([i.id, i.kind, i.published_at, rest.length], ["soundcloud:7", "reblog", "2026-11-25T15:46:20.000Z", 0]);
  assert.equal(soundcloud.parseLikes([{ created_at: "2026-11-25T15:46:20Z", track: { ...track, user_id: 42 } }], NOW, ["42"]).length, 0); // my own music is skipped
});


test("youtube watch page: title, upload date, escaped description", () => {
  const html = `<meta name="title" content="A &amp; B"><meta itemprop="uploadDate" content="2022-07-28T10:58:20-04:00">..."shortDescription":"line1\\nline \\"2\\""`;
  const v = youtube.parseWatch(html, "abc123abc12", NOW);
  assert.deepEqual([v.id, v.title, v.published_at, v.text], ["youtube:abc123abc12", "A & B", "2022-07-28T14:58:20.000Z", 'line1\nline "2"']);
});

test("quartz backfill: first commit = added, later commits = updated, grouped by day", () => {
  const index = { a: { slug: "a", title: "Alpha" }, b: { slug: "b" }, index: { slug: "index", title: "Home" } };
  const history = {
    a: ["2024-01-12T06:00:00Z", "2024-01-12T08:00:00Z", "2024-03-01T00:00:00Z"], // edited the day it was created, then again later
    b: ["2024-01-12T07:00:00Z"],
    index: ["2024-03-01T05:00:00Z", "2024-03-01T09:00:00Z"],
    gone: ["2024-01-01T00:00:00Z"], // not in the index: skipped
  };
  const items = fromHistory(history, index, { site_url: "https://s.io/c" }, NOW);
  assert.deepEqual(items.map((i) => [i.id, i.title, i.published_at, i.text]).sort(), [
    ["quartz:backfill-added-2024-01-12", "added 2 pages", "2024-01-12T07:00:00.000Z", "Alpha (added)\nb (added)"],
    ["quartz:backfill-added-2024-03-01", "added 1 page", "2024-03-01T05:00:00.000Z", "Home (added)"],
    ["quartz:backfill-updated-2024-03-01", "updated 1 page", "2024-03-01T00:00:00.000Z", "Alpha (updated)"],
  ]);
});

import { addDays, dayOf, digests, newRepos } from "./github.ts";

test("github: new repos skip forks; digests group by New York day and repo", () => {
  const repos = [
    { name: "mine", html_url: "https://github.com/u/mine", description: "d", created_at: "2026-10-28T00:00:00Z", pushed_at: "", fork: false },
    { name: "theirs", html_url: "https://github.com/u/theirs", description: null, created_at: "2026-09-12T00:00:00Z", pushed_at: "", fork: true },
  ];
  assert.deepEqual(newRepos(repos, NOW).map((i) => [i.id, i.title, i.text]), [["github:repo:mine", "mine", "d"]]);
  // 2026-10-02T03:30Z is still Oct 1 in New York.
  assert.equal(dayOf("2026-10-02T03:30:00Z"), "2026-10-01");
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
  const a = { name: "a", html_url: "https://github.com/u/a" }, b = { name: "b", html_url: "https://github.com/u/b" };
  const out = digests([
    { repo: a, dates: ["2026-10-02T03:30:00Z", "2026-10-01T15:00:00Z", "2026-10-05T12:00:00Z"] },
    { repo: b, dates: ["2026-10-01T16:00:00Z"] },
  ], "u", "2026-10-01", "2026-10-04", NOW);
  assert.equal(out.length, 1); // Oct 5 is past `to`
  assert.deepEqual([out[0].id, out[0].title, out[0].text, out[0].url], ["github:commits:2026-10-01", "3 commits in 2 repos", "a (2)\nb (1)", "https://github.com/u"]);
});

test("tumblr: an auto-title that repeats the text is dropped, a real title is kept", () => {
  assert.equal(tumblr.realTitle("DJ WORM tour merch", "DJ WORM tour merch"), undefined);
  assert.equal(tumblr.realTitle("a long caption that…", "a long caption that goes on"), undefined);
  assert.equal(tumblr.realTitle("my post", "something else"), "my post");
  assert.equal(tumblr.realTitle("only a title", ""), "only a title");
});

test("imagesOf: largest srcset candidate, else src", () => {
  const sized = '<img src="https://t/s640x960/a.png" srcset="https://t/s75x75_c1/b.png 75w, https://t/s1280x1920/c.png 1280w, https://t/s640x960/a.png 640w">';
  assert.deepEqual(imagesOf(sized + '<img src="https://i/plain.jpg">'), ["https://t/s1280x1920/c.png", "https://i/plain.jpg"]);
});

test("arena: a new channel is a post; private and others' channels are skipped", () => {
  const ch = (id: number, over: object = {}) => ({ id, title: "t" + id, slug: "s" + id, visibility: "closed", created_at: "2026-10-20T00:00:00Z", owner: { id: 7, slug: "me" }, description: { plain: "d" }, ...over });
  assert.deepEqual(arena.channelPosts([ch(1, { title: "\ufeec tine" })], 7, NOW), []); // ﻬ-titled channels are never shown
  assert.deepEqual(sinceCursor([{ title: "\ufeec x", visibility: "public", updated_at: "2026-01-01" }]).open, []);
  const out = arena.channelPosts([ch(1), ch(2, { visibility: "private" }), ch(3, { owner: { id: 8, slug: "x" } })], 7, NOW);
  assert.deepEqual(out.map((i) => [i.id, i.kind, i.type, i.title, i.url]), [["arena:channel:1", "post", "channel", "t1", "https://www.are.na/me/s1"]]);
});

test("arena: cursor is the newest updated_at whatever the list order; only newer, non-private channels are re-read", () => {
  const ch = (id: string, updated_at: string, visibility = "closed") => ({ id, updated_at, visibility });
  const list = [ch("a", "2025-10-04T00:00:00Z"), ch("b", "2026-11-04T00:00:00Z"), ch("c", "2026-01-01T00:00:00Z"), ch("p", "2026-12-01T00:00:00Z", "private")];
  const first = sinceCursor(list);
  assert.equal(first.open.length, 3);
  assert.equal(first.cursor, "2026-12-01T00:00:00Z"); // private channels still move the cursor: cheaper than re-reading
  const again = sinceCursor(list, first.cursor);
  assert.deepEqual([again.open.length, again.cursor], [0, first.cursor]);
  assert.deepEqual(sinceCursor(list, "2026-01-01T00:00:00Z").open.map((c) => c.id), ["b"]);
});

import * as lastfm from "./lastfm.ts";

test("lastfm: loved tracks are reblogs dated by when I loved them; a single track still parses", () => {
  const t = { name: "Song", url: "https://www.last.fm/music/Band/_/Song", date: { uts: "1782000000" }, artist: { name: "Band" } };
  const [a] = lastfm.parse({ lovedtracks: { track: [t] } }, NOW);
  assert.deepEqual([a.title, a.kind, a.type, a.published_at, a.meta], ["Band – Song", "reblog", "audio", "2026-06-21T00:00:00.000Z", { artist: "Band" }]);
  assert.equal(lastfm.parse({ lovedtracks: { track: t } }, NOW)[0].id, a.id); // json with one track is an object, not a list
  assert.deepEqual(lastfm.parse({ lovedtracks: {} }, NOW), []);
});

test("lastfm: scrobbles roll up per New York day, grouped by artist; now-playing and out-of-range days are skipped", () => {
  const play = (uts: number, artist: string, name: string) => ({ artist: { "#text": artist }, name, date: { uts: String(uts) } });
  const d1 = 1782000000; // 2026-06-21 00:00 UTC = June 20, 8pm New York
  const tracks = [{ artist: { "#text": "Now" }, name: "Playing" }, play(d1 + 120, "A", "Two"), play(d1 + 90, "A", "One"), play(d1 + 60, "B", "Solo"), play(d1, "A", "One"), play(d1 + 86400 * 5, "Z", "Later")];
  const out = lastfm.playDigests(tracks, "me", "2026-06-20", "2026-06-20", NOW);
  assert.deepEqual(out.map((i) => [i.id, i.title, i.kind, i.text]), [["lastfm:plays:2026-06-20", "listened to 4 tracks", "activity", "**A** (3)\n- One (2)\n- Two\n**B**: Solo"]]);
  assert.equal(out[0].published_at, "2026-06-21T00:02:00.000Z");
});

test("rss: RSS 2.0 and Atom entries, hostile-safe ids, micro-post title dropped", async () => {
  const rss = await import("./rss.ts");
  const [a] = rss.parse(`<rss><channel><item><title>hello world</title><guid>https://x/1</guid><link>https://x/1</link>
  <pubDate>Tue, 27 Oct 2026 20:00:00 GMT</pubDate><description>hello world and more</description></item></channel></rss>`, NOW, "bluesky");
  assert.equal(a.title, undefined);
  assert.match(a.id, /^bluesky:[0-9a-f]{12}$/);
  const [b] = rss.parse(`<feed><entry><title>T</title><id>tag:1</id><link rel="alternate" href="https://y/1"/>
  <published>2026-10-27T20:00:00Z</published><content type="html">&lt;p&gt;body&lt;/p&gt;</content></entry></feed>`, NOW, "letterboxd");
  assert.deepEqual([b.title, b.text, b.url], ["T", "body", "https://y/1"]);
});

import likes from "./soundcloud_likes.ts";
test("soundcloud likes: daily gate, and paging stops at the cursor", async () => {
  const real = globalThis.fetch, ev = process.env.GITHUB_EVENT_NAME;
  const t = (id: number, at: string) => ({ created_at: at, track: { kind: "track", public: true, id, title: "t", user_id: 1, permalink_url: `https://soundcloud.com/a/${id}`, created_at: "2013-01-01T00:00:00Z" } });
  const pages: Record<string, any> = { "limit=50": { collection: [t(3, "2026-11-03T00:00:00Z"), t(2, "2026-11-02T00:00:00Z")], next_href: "https://api-v2.soundcloud.com/p2?x=1" }, "p2": { collection: [t(1, "2026-11-01T00:00:00Z")] } };
  const calls: string[] = [];
  globalThis.fetch = (async (u: string) => {
    calls.push(u);
    if (u === "https://soundcloud.com/") return { text: async () => '<script src="https://a-v2.sndcdn.com/assets/a.js"></script>' };
    if (u.endsWith("a.js")) return { text: async () => 'client_id:"' + "a".repeat(32) + '"' };
    return { ok: true, json: async () => pages[u.includes("p2") ? "p2" : "limit=50"] };
  }) as any;
  try {
    process.env.GITHUB_EVENT_NAME = "push";
    assert.deepEqual((await likes({ user_id: "9" }, {})).items, []); // pushes never poll
    assert.equal(calls.length, 0);
    process.env.GITHUB_EVENT_NAME = "workflow_dispatch";
    const first = await likes({ user_id: "9" }, {});
    assert.deepEqual([first.items.length, first.state.cursor], [2, "2026-11-03T00:00:00Z"]); // first run: one page only
    const next = await likes({ user_id: "9" }, { cursor: "2026-10-31T00:00:00Z" });
    assert.equal(next.items.length, 3); // cursor older than page 1's last like: follows next_href
    const caught = await likes({ user_id: "9" }, { cursor: "2026-11-02T00:00:00Z" });
    assert.equal(caught.items.length, 2); // page 1 reaches the cursor: stops
  } finally { globalThis.fetch = real; process.env.GITHUB_EVENT_NAME = ev; if (ev === undefined) delete process.env.GITHUB_EVENT_NAME; }
});

test("decode: curly quotes and dashes", () => {
  assert.equal(htmlToText("don&rsquo;t &ldquo;x&rdquo; a&ndash;b"), "don’t “x” a–b");
});

test("substack: full text and photos come from content:encoded, keyed like the stored item", () => {
  const xml = `<rss><channel><item><title>t</title><link>https://sump.substack.com/p/hello?x=1</link><guid>g</guid>
  <content:encoded><![CDATA[<h2>big</h2><p>one &amp; two</p><figure><img src="https://i/a.jpg"></figure>]]></content:encoded></item></channel></rss>`;
  const full = substack.parseFull(xml, "sump");
  assert.deepEqual([...full.keys()], ["substack:sump:hello"]);
  assert.deepEqual(full.get("substack:sump:hello"), { text: "big\n\none & two", images: ["https://i/a.jpg"] });
});

test("x: a long post uses note_tweet, for my own posts and retweeted ones", () => {
  const long = { text: "the whole long post https://t.co/n", entities: { urls: [{ url: "https://t.co/n", expanded_url: "https://example.org/n" }] } };
  const at = "2026-10-27T10:00:00.000Z";
  const [own, re] = x.parse({ data: [{ id: "1", text: "the whole…", note_tweet: long, created_at: at }, { id: "2", text: "RT @bob: the whole…", created_at: at, referenced_tweets: [{ type: "retweeted", id: "3" }] }],
    includes: { tweets: [{ id: "3", text: "the whole…", note_tweet: long }] } }, "me", NOW);
  assert.deepEqual([own.text, re.text], ["the whole long post https://example.org/n", "the whole long post https://example.org/n"]);
});

test("synesthesia: public notes from the Next.js payload", () => {
  const note = (id: string, pub: boolean) => ({ id, created_at: "2026-02-12T18:08:07.449+00:00", media_id: "abc", content: [], public: pub, media_type: "song", text_content: "Song/:/:/:Artist/:/:/:Album/:/:/:my note", isrc: "X1" });
  const html = `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ notes: [note("a-1", true), note("b-2", false)] }))}])</script>`;
  const items = synesthesia.parse(html, NOW, "https://p/tags");
  assert.equal(items[0].meta.post_url, "https://p/tracks/abc");
  assert.deepEqual(items.map((i) => [i.id, i.title, i.text, i.url]), [["synesthesia:a-1", "Song — Artist", "my note", "https://open.spotify.com/track/abc"]]);
  assert.throws(() => synesthesia.parse("<html></html>", NOW, "https://p"));
});

test("rss: titled posts are teasers unless the feed is marked full", () => {
  const body = "x".repeat(400);
  const xml = `<rss><channel><item><title>T</title><guid>g</guid><pubDate>Tue, 27 Oct 2026 20:00:00 GMT</pubDate><description>${body}</description></item></channel></rss>`;
  assert.equal(rss.parse(xml, NOW, "m")[0].text.length, 300);
  assert.equal(rss.parse(xml, NOW, "pi.fyi", true)[0].text, body);
});

test("dueDaily: 20h since the last check on schedule, always by hand, never on push", () => {
  const at = Date.parse(NOW), prev = { checked_at: NOW };
  assert.equal(dueDaily(prev, "schedule", at + 19 * 3600_000), false);
  assert.equal(dueDaily(prev, "schedule", at + 20 * 3600_000), true);
  assert.equal(dueDaily({}, "schedule", at), true);
  assert.equal(dueDaily(prev, "workflow_dispatch", at), true);
  assert.equal(dueDaily({}, "push", at), false);
});

test("getEach: one failing feed is reported and the others still come through", async (t) => {
  const { getEach } = await import("../feed.ts");
  t.mock.method(globalThis, "fetch", async (u: string) => new Response("ok", { status: u.includes("bad") ? 403 : 200 }));
  t.mock.method(globalThis, "setTimeout", (f: () => void) => f()); // skip the retry backoff
  const r = await getEach(["https://good", "https://bad"], {});
  assert.deepEqual(r.fresh, [["https://good", "ok"]]);
  assert.match(r.error!, /bad -> HTTP 403/);
  assert.deepEqual(Object.keys(r.state.feeds), ["https://good"]);
});
