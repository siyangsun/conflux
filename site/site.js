// Click-to-load embeds: swap the thumbnail button for the iframe.
document.addEventListener("click", (e) => {
  const b = e.target.closest(".embed");
  if (!b) return;
  const f = document.createElement("iframe");
  f.src = b.dataset.src;
  f.height = b.dataset.h;
  f.allow = "autoplay;encrypted-media;fullscreen";
  f.allowFullscreen = true;
  f.className = "embed";
  b.replaceWith(f);
});

// "checked N min ago" from the latest successful workflow run; falls back to the baked-in build time.
(() => {
  const el = document.getElementById("checked");
  if (!el) return;
  const ago = (t) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 6e4));
    return m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago";
  };
  const show = (p, t) => (el.textContent = p + " " + ago(t));
  show("updated", el.dataset.built);
  if (location.hostname === "localhost") return; // the repo's run history is only meaningful on the deployed site
  fetch("https://api.github.com/repos/" + el.dataset.repo + "/actions/workflows/feed.yml/runs?per_page=1&status=success")
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((j) => {
      const t = j.workflow_runs[0] && j.workflow_runs[0].updated_at;
      if (t) show("checked", t);
    })
    .catch(() => {});
})();

// Search results and "on this day" share a row format: search.json rows are [label, link, lead, date, lowercase text].
const result = (r) => {
  const li = document.createElement("li"), a = document.createElement("a"), m = document.createElement("span");
  a.href = r[1];
  a.textContent = r[0];
  m.className = "meta";
  m.textContent = " " + r[3] + " · " + r[2];
  li.append(a, m);
  return li;
};

// Search page: load search.json once, show items containing every word typed.
(() => {
  const q = document.getElementById("q");
  if (!q) return;
  const out = document.getElementById("results");
  let rows;
  const run = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    out.replaceChildren();
    if (!rows || !words.length) return;
    for (const r of rows.filter((r) => words.every((w) => r[4].includes(w))).slice(0, 100)) out.append(result(r));
  };
  q.value = new URLSearchParams(location.search).get("q") || ""; // the query lives in the URL, so Back restores it
  q.addEventListener("input", () => {
    history.replaceState(null, "", q.value ? "?q=" + encodeURIComponent(q.value) : location.pathname);
    run();
  });
  fetch(q.dataset.src).then((r) => r.json()).then((j) => { rows = j; run(); });
})();

// On this day: today's month-day file (built per day, see src/build/index.ts) holds the rendered posts of every year; show the earlier years. Files are keyed by New York date.
(() => {
  const box = document.getElementById("today");
  if (!box) return;
  const now = new Date(), md = String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  fetch(box.dataset.src + md + ".json")
    .then((r) => (r.ok ? r.json() : []))
    .then((years) => {
      const past = years.filter(([y]) => y !== String(now.getFullYear()));
      if (!past.length) return (box.textContent = "Nothing on this day.");
      for (const [y, html] of past) {
        const h = document.createElement("h2"), d = document.createElement("div");
        h.className = "list";
        h.textContent = y;
        d.innerHTML = html; // our own build output, already escaped
        box.append(h, d);
      }
    });
})();

// "text only" toggle: the class is applied early by an inline script in <head>; the choice is remembered per browser.
(() => {
  const a = document.getElementById("textonly");
  if (!a) return;
  const label = () => (a.textContent = document.documentElement.classList.contains("text") ? "show media" : "text only");
  label();
  a.addEventListener("click", (e) => {
    e.preventDefault();
    const on = document.documentElement.classList.toggle("text");
    try { on ? (localStorage.textonly = 1) : localStorage.removeItem("textonly"); } catch {}
    label();
  });
})();
