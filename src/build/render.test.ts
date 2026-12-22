import { test } from "node:test";
import { match } from "../hide.ts";
import { jsonFeed } from "./feeds.ts";
import assert from "node:assert/strict";
import { clip, entryUrl, hasPage, paragraphs, renderItem } from "./render.ts";

test("paragraphs links bare URLs, keeps trailing punctuation outside, stays escaped", () => {
  assert.equal(paragraphs("see https://a.com/x?a=1&b=2."), '<p>see <a href="https://a.com/x?a=1&#38;b=2" rel="noopener">https://a.com/x?a=1&#38;b=2</a>.</p>');
  assert.equal(paragraphs('x <b> "https://a.com"'), '<p>x &#60;b&#62; &#34;<a href="https://a.com" rel="noopener">https://a.com</a>&#34;</p>');
});

test("x tweets link @mentions and #hashtags; other sources and emails/entities are left alone", () => {
  assert.equal(paragraphs("hi @bob_1 #cool-ish a@b.com #123 &amp;", "x"),
    '<p>hi <a href="https://x.com/bob_1" rel="noopener">@bob_1</a> <a href="https://x.com/hashtag/cool" rel="noopener">#cool</a>-ish a@b.com #123 &#38;amp;</p>');
  assert.equal(paragraphs("hi @bob #tag", "tumblr"), "<p>hi @bob #tag</p>");
});

test("clip cuts at a word with an ellipsis, and leaves short text alone", () => {
  assert.equal(clip("one two three", 8), "one two…");
  assert.equal(clip("a\n b", 80), "a b");
});

test("synesthesia dates link to the note (meta.post_url); the title keeps the Spotify link", () => {
  const i = { id: "synesthesia:1", source: "synesthesia", type: "post", kind: "post", title: "a — b", text: "", url: "https://open.spotify.com/track/abc123", published_at: "2026-01-01T00:00:00Z", fetched_at: "2026-01-01T00:00:00Z", images: [], tags: [], visibility: "public", meta: { post_url: "https://www.synesthesia.club/profile/u/tracks/abc123" } } as Parameters<typeof renderItem>[0];
  assert.equal(hasPage(i), false);
  assert.match(entryUrl(i), /\/tracks\/abc123$/);
  assert.equal(JSON.parse(jsonFeed([i])).items[0].external_url, i.url);
  assert.deepEqual(match(String(i.meta.post_url), [i]), [i]);
  const html = renderItem(i);
  assert.match(html, /href="https:\/\/www\.synesthesia\.club\/profile\/[\w-]+\/tracks\/abc123" rel="noopener"><time/);
  assert.match(html, /<h2><a href="https:\/\/open\.spotify\.com\/track\/abc123"/);
});
