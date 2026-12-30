import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Item } from "./types.ts";

const DIR = "data/items";
const byNewest = (a: Item, b: Item) => b.published_at.localeCompare(a.published_at);

// ponytail: loads every shard; add an id index if this gets slow (~50k items)
export function loadAll(dir = DIR): Item[] {
  try {
    return readdirSync(dir)
      .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
      .flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as Item[])
      .sort(byNewest);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; // nothing stored yet
    throw e; // an unreadable shard must stop the run: treating it as empty would overwrite healthy months
  }
}

const month = (i: Item) => i.published_at.slice(0, 7);

// Applies a batch: appends unseen ids, replaces items whose `rev` changed, drops `remove` ids.
// Rewrites only the touched month files.
export function addItems(incoming: Item[], dir = DIR, remove: string[] = []) {
  const stored = new Map(loadAll(dir).map((i) => [i.id, i]));
  const touched = new Set<string>();
  const added: Item[] = [];
  let changed = 0;
  for (const i of incoming) {
    if (i.visibility !== "public") continue;
    const old = stored.get(i.id);
    if (old && !(i.rev && i.rev !== old.rev)) continue;
    if (old) { touched.add(month(old)); changed++; } else added.push(i);
    touched.add(month(i));
    stored.set(i.id, old ? { ...i, visibility: old.visibility } : i); // an edit must not unhide
  }
  for (const id of remove) {
    const old = stored.get(id);
    if (!old) continue;
    touched.add(month(old));
    stored.delete(id);
    changed++;
  }
  mkdirSync(dir, { recursive: true });
  for (const m of touched) {
    const list = [...stored.values()].filter((i) => month(i) === m).sort(byNewest);
    writeFileSync(`${dir}/${m}.json`, JSON.stringify(list, null, 2) + "\n");
  }
  return { added, changed };
}

// Patches the items with these ids and rewrites only their month files; returns how many matched.
export function update(ids: Set<string>, patch: Partial<Item>, dir = DIR): number {
  const all = loadAll(dir), hit = all.filter((i) => ids.has(i.id));
  for (const i of hit) Object.assign(i, patch);
  for (const m of new Set(hit.map(month))) writeFileSync(`${dir}/${m}.json`, JSON.stringify(all.filter((i) => month(i) === m), null, 2) + "\n");
  return hit.length;
}
