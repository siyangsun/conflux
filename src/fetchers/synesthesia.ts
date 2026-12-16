import { get, item, iso } from "../feed.ts";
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
      published_at: iso(n.created_at),
      fetched_at: now,
    });
  });
}

// Daily: scheduled runs only in the 13:07 UTC slot, manual runs always, pushes never.
const synesthesia: Fetcher = async (cfg, prev) => {
  const ev = process.env.GITHUB_EVENT_NAME, d = new Date();
  if (ev === "push" || (ev === "schedule" && !(d.getUTCHours() === 13 && d.getUTCMinutes() < 20))) return { items: [], state: {} };
  const url = `https://www.synesthesia.club/profile/${cfg.user_id}/tags`;
  const r = await get(url, prev);
  return r ? { items: parse(r.text, new Date().toISOString(), url), state: r.cache } : { items: [], state: {} };
};

export default synesthesia;
export const required = ["user_id"];
