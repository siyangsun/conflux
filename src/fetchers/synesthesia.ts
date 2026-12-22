import { dueDaily, get, item, iso } from "../feed.ts";
import type { Fetcher, Item } from "../types.ts";

// My public Synesthesia Club notes (music journal), read from the profile page's server-rendered Next.js payload; there is no public API.
// ponytail: first page only; follow the site's pagination if more than a page of notes can appear between runs.
export function parse(html: string, now: string, url: string): Item[] {
  const flight = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => JSON.parse(m[1])).join("");
  // Each note is a flat run of fields, starting at its "id"/"created_at" pair and ending at "isrc".
  const notes = [...flight.matchAll(/\{"id":"[\w-]+","created_at":.*?"isrc":(?:null|"\w*")\}/g)].map((m) => JSON.parse(m[0]));
  if (!notes.length && !flight.includes('"notes":[]')) throw new Error("synesthesia: no notes found, page format changed?");
  return notes.filter((n) => n.public).map((n) => {
    // text_content is "song/:/:/:artist/:/:/:album/:/:/:note"
    const [song, artist, , ...body] = String(n.text_content).split("/:/:/:");
    return item({
      id: `synesthesia:${n.id}`,
      source: "synesthesia",
      type: "post",
      title: `${song} — ${artist}`,
      text: body.join("/:/:/:"),
      url: n.media_type === "song" ? `https://open.spotify.com/track/${n.media_id}` : url,
      // the note itself, on my track page (other notes: url is already on synesthesia)
      meta: n.media_type === "song" ? { post_url: url.replace(/tags$/, `tracks/${n.media_id}`) } : {},
      published_at: iso(n.created_at),
      fetched_at: now,
    });
  });
}

// Checked once a day (dueDaily).
const synesthesia: Fetcher = async (cfg, prev) => {
  if (!dueDaily(prev)) return { items: [], state: {} };
  const url = `https://www.synesthesia.club/profile/${cfg.user_id}/tags`;
  const r = await get(url, prev);
  const now = new Date().toISOString();
  return { items: r ? parse(r.text, now, url) : [], state: { ...r?.cache, checked_at: now } };
};

export default synesthesia;
export const required = ["user_id"];
