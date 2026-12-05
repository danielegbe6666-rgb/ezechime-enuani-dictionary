// Public dictionary app.
import { onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { collection, addDoc, serverTimestamp, doc, setDoc, deleteDoc, runTransaction } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import {
  auth, db, h, ICONS, onLongPress, actionSheet, MARK_SVG, SPIRAL_PATH, CATEGORIES, posLabel, plain, initialOf, compareEntries,
  loadSeed, readCache, loadLiveEntries, loadFeatureFlags, loadStories, refNumber, formatRef, roleOf, can, audioUrl, citations, entryUrl
} from "./core.js";
import { isOn } from "./features.js";
import { SITE, OWNER_EMAIL } from "./config.js";
import { mountTextSize } from "./textsize.js";
import { charPad } from "./charpad.js";
mountTextSize(document.getElementById("textsize"));

const state = { entries: [], flags: {}, role: "", category: "", query: "", limit: 200, live: false, stories: [] };
const $ = s => document.querySelector(s);
const main = $("#main");
const layer = $("#layer");

/* ---------- Boot ---------- */

$("#brand-mark").innerHTML = MARK_SVG;
$("#search-icon").outerHTML = ICONS.search;
$("#share-site").innerHTML = ICONS.share;
const coil = $("#hero-coil");
coil.setAttribute("d", SPIRAL_PATH);
try { const len = Math.ceil(coil.getTotalLength()); coil.style.strokeDasharray = len; coil.style.strokeDashoffset = len; } catch { /* old browser */ }

const params = new URLSearchParams(location.search);
state.query = params.get("q") || "";
$("#q").value = state.query;

(async function boot() {
  await null; // let the rest of this module finish loading before the first draw
  const cached = readCache();
  state.entries = cached ? cached.entries : await loadSeed();
  route();
  try {
    state.entries = await loadLiveEntries();
    state.live = true;
  } catch (e) {
    console.warn("Showing saved words; live list unavailable.", e);
  }
  [state.flags, state.stories] = await Promise.all([loadFeatureFlags(), loadStories()]);
  route();
})();

onAuthStateChanged(auth, async user => {
  state.role = await roleOf(user);
  document.body.classList.toggle("is-team", can.edit(state.role));
  route();
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

/* ---------- Routing ---------- */

document.addEventListener("click", e => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  go(url.pathname + url.search + url.hash);
});
addEventListener("popstate", route);

function go(path) {
  history.pushState({}, "", path);
  route();
}

function route() {
  const path = location.pathname.replace(/\/index\.html$/, "/");
  const staff = can.view(state.role);
  $("[data-nav=learn]").hidden = !isOn(state.flags, "flashcards", staff);
  $("[data-nav=stories]").hidden = !state.stories.length;
  const storyMatch = path.match(/^\/s\/([^/]+)/);
  const word = path.match(/^\/w\/([^/]+)/);
  if (path === "/numbers") state.category = "Numbers";
  const page = storyMatch || path === "/stories" ? "stories" : word ? "home" : path === "/about" ? "about" : path === "/contribute" ? "contribute" : path === "/learn" ? "learn" : "home";
  document.querySelectorAll("[data-nav]").forEach(a => a.dataset.nav === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("#hero").hidden = page !== "home";
  if (page === "stories") { stopStory(); storyMatch ? renderStory(decodeURIComponent(storyMatch[1])) : renderStories(); }
  else if (page === "about") renderAbout();
  else if (page === "contribute") renderContribute();
  else if (page === "learn" && isOn(state.flags, "flashcards", staff)) renderLearn();
  else renderHome();
  if (page !== "stories") stopStory();
  if (word) openEntry(decodeURIComponent(word[1])); else closeSheet(false);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

/* ---------- Search ---------- */

function score(e, q) {
  if (!q) return 1;
  const words = e.search.split(" ");
  if (e.search === q) return 100;
  if (words.includes(q)) return 90;
  if (e.search.startsWith(q)) return 80;
  if (words.some(w => w.startsWith(q))) return 70;
  if (e.search.includes(q)) return 60;
  const m = e.searchMeaning;
  if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(m)) return 50;
  if (m.includes(q)) return 40;
  return 0;
}

function results() {
  const q = plain(state.query);
  let list = state.entries.filter(e => !state.category || e.category === state.category);
  if (q) {
    list = list.map(e => [score(e, q), e]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0] || compareEntries(a[1], b[1])).map(([, e]) => e);
  } else {
    list = [...list].sort(compareEntries);
  }
  return list;
}

const searchInput = $("#q");
searchInput.addEventListener("input", () => {
  state.query = searchInput.value;
  state.limit = 200;
  const url = new URL(location.href);
  if (state.query) url.searchParams.set("q", state.query); else url.searchParams.delete("q");
  history.replaceState({}, "", url.pathname === "/" ? url.pathname + url.search : "/" + url.search);
  renderList();
});
$("#search-form").addEventListener("submit", e => { e.preventDefault(); searchInput.blur(); });
document.addEventListener("keydown", e => {
  if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); searchInput.focus(); }
  if (e.key === "Escape" && layer.childElementCount) closeSheet();
});

/* ---------- Home ---------- */

function renderHome() {
  const staff = can.view(state.role);
  const counts = {};
  state.entries.forEach(e => { counts[e.category] = (counts[e.category] || 0) + 1; });
  const cats = Object.keys(counts).sort((a, b) => CATEGORIES.indexOf(a) - CATEGORIES.indexOf(b) || a.localeCompare(b));
  const audioCount = state.entries.filter(e => e.audio.length).length;
  $("#stats").replaceChildren(
    h("strong", {}, state.entries.length.toLocaleString("en")), " words so far, ",
    h("strong", {}, audioCount.toLocaleString("en")), audioCount === 1 ? " with sound." : " with sound."
  );

  const chip = (label, value, n) => h("button", {
    class: "chip", type: "button", "aria-pressed": String(state.category === value),
    onclick: () => { state.category = state.category === value && value ? "" : value; state.limit = 200; renderHome(); }
  }, label, n != null ? h("span", {}, n) : null);

  const aside = [];
  if (isOn(state.flags, "word-of-day", staff)) aside.push(wordOfDay());
  if (counts["Numbers"] && state.category !== "Numbers") aside.push(h("section", { class: "panel card" },
    h("h3", {}, "Count in Énuani"),
    h("p", {}, `See all ${counts["Numbers"]} numbers in order, with each word beside its figure.`),
    h("div", { class: "wotd-actions" }, h("button", { class: "btn secondary", type: "button", onclick: () => { state.category = "Numbers"; renderHome(); document.getElementById("list")?.scrollIntoView({ behavior: "smooth" }); } }, "Show the numbers"))));
  aside.push(h("section", { class: "panel card" },
    h("h3", {}, can.edit(state.role) ? "Add a word" : "Know a word we are missing?"),
    h("p", {}, can.edit(state.role) ? "You are signed in to the team. Words you add go live straight away." : "Send it in. The editors check every word before it is published, and credit you."),
    h("div", { class: "wotd-actions" }, h("a", { class: "btn secondary", href: "/contribute", "data-link": true }, can.edit(state.role) ? "Add a word" : "Contribute a word"))
  ));
  aside.push(h("section", { class: "panel card" },
    h("h3", {}, "Using a word in your work?"),
    h("p", {}, "Every word has a permanent number and address. Open it and choose Cite this word."),
    h("div", { class: "wotd-actions" }, h("a", { class: "btn quiet", href: "/about#cite", "data-link": true }, "How to cite"))
  ));

  main.replaceChildren(
    h("div", { class: "chips", role: "group", "aria-label": "Filter by category" },
      chip("All words", "", state.entries.length), cats.map(c => chip(c, c, counts[c]))),
    h("div", { class: "layout has-aside" },
      h("section", { class: "panel", "aria-labelledby": "list-title", id: "list" }),
      h("div", { class: "aside" }, aside))
  );
  renderList();
}

function renderList() {
  const box = $("#list");
  if (!box) return;
  const list = results();
  const shown = list.slice(0, state.limit);
  const title = state.query ? `Results for “${state.query}”` : state.category || "All words";
  const head = h("div", { class: "list-head" }, h("h2", { id: "list-title" }, title), h("span", { class: "count" }, `${list.length} ${list.length === 1 ? "word" : "words"}`));
  if (!list.length) {
    box.replaceChildren(head, h("div", { class: "empty" },
      h("strong", {}, "No word matches yet"),
      h("p", {}, "Try another spelling or an English meaning. If the word is missing, you can add it."),
      h("a", { class: "btn secondary", href: "/contribute" + (state.query ? "?word=" + encodeURIComponent(state.query) : ""), "data-link": true }, "Contribute this word")));
    return;
  }
  if (state.category === "Numbers" && !state.query) { box.replaceChildren(head, numbersTable(list)); return; }
  const nodes = [head];
  let letter = null, ul = null;
  const grouped = !state.query;
  shown.forEach(e => {
    const L = initialOf(e.term);
    if (grouped && L !== letter) {
      letter = L;
      nodes.push(h("h3", { class: "letter" }, L));
      ul = null;
    }
    if (!ul) { ul = h("ul", { class: "entries" }); nodes.push(ul); }
    ul.append(row(e));
  });
  if (list.length > shown.length) {
    nodes.push(h("div", { class: "empty" }, h("button", { class: "btn secondary", type: "button", onclick: () => { state.limit += 300; renderList(); } }, `Show ${Math.min(300, list.length - shown.length)} more`)));
  }
  box.replaceChildren(...nodes);
}

const numValue = e => { const n = parseFloat(String(e.number ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : Infinity; };

function numbersTable(list) {
  const sorted = [...list].sort((a, b) => numValue(a) - numValue(b) || compareEntries(a, b));
  return h("table", { class: "numbers" },
    h("thead", {}, h("tr", {}, h("th", {}, "Énuani"), h("th", {}, "English"), h("th", { class: "n-play" }, h("span", { class: "visually-hidden" }, "Sound")), h("th", {}, "Number"))),
    h("tbody", {}, sorted.map(e => h("tr", {},
      h("td", { class: "n-word", lang: "ig" }, h("a", { href: `/w/${encodeURIComponent(e.ref || e.id)}`, "data-link": true }, e.term)),
      h("td", { class: "n-en" }, e.meaning),
      h("td", { class: "n-play" }, e.audio.length ? playButton(e.audio[0], `Play ${e.term}`) : null),
      h("td", { class: "n-num" }, e.number ?? "")))));
}

function row(e) {
  const meaning = e.category === "Native Human Names" ? `Name: ${e.meaning}` : e.meaning;
  const link = h("a", { class: "entry-link", href: `/w/${encodeURIComponent(e.ref || e.id)}`, "data-link": true, lang: "ig" },
    h("span", { class: "term" }, e.term),
    h("span", { class: "gloss", lang: "en" }, meaning),
    h("span", { class: "row-meta", lang: "en" }, h("span", { class: "cat" }, e.category), e.audio.length ? playButton(e.audio[0], `Play ${e.term}`) : null));
  if (can.edit(state.role)) onLongPress(link, () => wordMenu(e));
  return h("li", { class: "entry-row" }, link);
}

// Team only: hold a word to edit or delete it.
function wordMenu(e) {
  const ref = e.ref || e.id;
  actionSheet(e.term, `${e.meaning} (${ref})`, [
    { label: "Edit word", run: () => { location.href = `/admin.html?edit=${encodeURIComponent(ref)}`; } },
    can.admin(state.role) ? { label: "Delete word", danger: true, run: () => deleteWord(e) } : null
  ]);
}

async function deleteWord(e) {
  if (e.seed) { toast("This built-in word is not in the database yet. Import the built-in words in the dashboard first."); return; }
  if (!confirm(`Delete “${e.term}” (${e.ref || e.id}) and its recordings permanently?`)) return;
  try {
    for (const a of e.audio) await deleteDoc(doc(db, "audio", a.clipId)).catch(() => {});
    await deleteDoc(doc(db, "entries", e.id));
    addDoc(collection(db, "audit"), { actor: (auth.currentUser?.email || "").toLowerCase(), action: "delete-word", target: e.ref || e.id, details: e.term, at: serverTimestamp() }).catch(() => {});
    state.entries = state.entries.filter(x => x !== e);
    renderList();
    toast(`Deleted ${e.term}`);
  } catch (err) {
    console.error(err);
    toast(String(err.code || "").includes("permission") ? "Not deleted: the database refused. Check the security rules." : "Not deleted. Check your connection.");
  }
}

function wordOfDay() {
  const pool = state.entries.filter(e => e.audio.length).length >= 30 ? state.entries.filter(e => e.audio.length) : state.entries;
  const day = Math.floor(Date.now() / 86400000);
  const e = [...pool].sort(compareEntries)[(day * 7919) % pool.length];
  if (!e) return null;
  return h("section", { class: "panel card wotd", "aria-label": "Word of the day" },
    h("div", { class: "label" }, "Word of the day"),
    h("div", { class: "term", lang: "ig" }, e.term),
    h("p", {}, e.meaning),
    h("div", { class: "wotd-actions" },
      e.audio.length ? playButton(e.audio[0], `Play ${e.term}`) : null,
      h("a", { class: "btn secondary", href: `/w/${e.ref || e.id}`, "data-link": true }, "Open word"),
      h("button", { class: "btn quiet", type: "button", onclick: () => share(`${e.term}: ${e.meaning}`, entryUrl(e), "Word link copied") }, h("span", { svg: ICONS.share }), "Share")));
}

/* ---------- Audio ---------- */

const player = new Audio();
let playingBtn = null;
player.addEventListener("ended", resetPlaying);
function resetPlaying() { if (playingBtn) { playingBtn.classList.remove("is-playing"); playingBtn.innerHTML = ICONS.play; } playingBtn = null; }

function playButton(clip, label, coll = "audio") {
  const b = h("button", { class: "play", type: "button", "aria-label": label, svg: ICONS.play });
  b.addEventListener("click", async ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (playingBtn === b) { player.pause(); resetPlaying(); return; }
    resetPlaying();
    playingBtn = b; b.classList.add("is-playing"); b.innerHTML = ICONS.pause;
    try { player.src = await audioUrl(clip.clipId, coll); await player.play(); }
    catch (err) { resetPlaying(); toast("This recording could not be played. Check your connection."); console.warn(err); }
  });
  return b;
}

/* ---------- Word sheet ---------- */

let lastFocus = null;
function openEntry(ref) {
  const e = state.entries.find(x => x.ref === ref || x.id === ref);
  if (!e) {
    if (!state.live) return; // wait for the live list
    showSheet(h("div", { class: "sheet-body" }, h("h2", { class: "headword" }, "Word not found"), h("p", {}, `There is no entry ${ref} yet.`)), ref);
    return;
  }
  document.title = `${e.term} — ${e.meaning} | ${SITE.name}`;
  setMeta(e);
  const isName = e.category === "Native Human Names";
  const forms = [];
  if (e.variants.length) forms.push(h("span", {}, (forms.length ? ". " : "") + "Also written ", h("b", { lang: "ig" }, e.variants.join(", "))));

  const facts = [
    ["Category", e.category],
    e.number != null && e.number !== "" ? ["Number", String(e.number)] : null,
    e.tone ? ["Tone", e.tone] : null,
    isName && e.gender ? ["Gender", { M: "Male", F: "Female", U: "Unisex" }[String(e.gender).toUpperCase()[0]] || e.gender] : null,
    isName && e.shortName ? ["Short form", e.shortName] : null,
    e.village ? ["Village", e.village] : null,
    e.source ? ["Source", e.source] : null,
    ["Variety", `${SITE.variety} Énuani`],
    e.ref ? ["Reference", e.ref] : null
  ].filter(Boolean);

  const body = h("div", { class: "sheet-body" },
    h("div", { class: "headword-row" },
      h("h2", { class: "headword", lang: "ig", id: "sheet-title" }, e.term),
      e.audio.length ? playButton(e.audio[0], `Play ${e.term}`) : null),
    forms.length ? h("p", { class: "forms" }, forms) : null,
    h("div", { class: "pos" }, posLabel(e.partOfSpeech) || (isName ? "Personal name" : "")),
    h("p", { class: "definition" }, e.meaning),
    e.examples.length ? h("div", { class: "section" }, h("h3", {}, e.examples.length > 1 ? "Examples" : "Example"),
      e.examples.map(x => h("p", { class: "example" }, h("span", { class: "src", lang: "ig" }, x.text), h("br"), h("span", { class: "tr" }, x.translation)))) : null,
    isName && e.originalPurpose ? h("div", { class: "section" }, h("h3", {}, "Why the name is given"), h("p", {}, e.originalPurpose)) : null,
    isName && e.culturalExplanation ? h("div", { class: "section" }, h("h3", {}, "Cultural meaning"), h("p", {}, e.culturalExplanation)) : null,
    !isName && e.culturalExplanation ? h("div", { class: "section" }, h("h3", {}, "Culture and use"), h("p", {}, e.culturalExplanation)) : null,
    e.notes ? h("div", { class: "section" }, h("h3", {}, "Meaning"), h("p", {}, e.notes)) : null,
    e.audio.length > 1 || (e.audio[0] && e.audio[0].speaker) ? h("div", { class: "section" }, h("h3", {}, "Recordings"),
      h("div", { class: "recordings" }, e.audio.map((a, i) => h("div", { class: "recording" }, playButton(a, `Play recording ${i + 1}`),
        [a.speaker ? `Spoken by ${a.speaker}` : `Recording ${i + 1}`, a.village ? `, ${a.village}` : "", a.recordedAt ? `, ${new Date(a.recordedAt).getFullYear()}` : ""].join(""))))) : null,
    h("div", { class: "section" }, h("h3", {}, "Details"), h("dl", { class: "facts" }, facts.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
    citeBox(e),
    h("div", { class: "sheet-actions" },
      h("button", { class: "btn secondary", type: "button", onclick: () => share(`${e.term}: ${e.meaning}`, entryUrl(e), "Word link copied") }, h("span", { svg: ICONS.share }), "Share"),
      h("a", { class: "btn quiet", href: `/contribute?correct=${encodeURIComponent(e.ref || e.id)}`, "data-link": true }, "Suggest a correction"))
  );
  showSheet(body, e.ref || "");
}

function citeBox(e) {
  const forms = citations(e);
  const text = h("p", { class: "cite-text" }, forms[0][1]);
  const tabs = forms.map(([name, value], i) => h("button", {
    type: "button", role: "tab", "aria-selected": String(i === 0),
    onclick: ev => { tabs.forEach(t => t.setAttribute("aria-selected", "false")); ev.currentTarget.setAttribute("aria-selected", "true"); text.textContent = value; }
  }, name));
  return h("div", { class: "section", id: "cite-word" },
    h("h3", {}, "Cite this word"),
    h("div", { class: "cite" },
      h("div", { class: "cite-tabs", role: "tablist", "aria-label": "Citation style" }, tabs),
      text,
      h("div", { class: "sheet-actions" }, h("button", { class: "btn secondary", type: "button", onclick: () => copy(text.textContent, "Citation copied") }, h("span", { svg: ICONS.copy }), "Copy citation"))));
}

function showSheet(body, ref) {
  lastFocus = lastFocus || document.activeElement;
  const close = h("button", { class: "icon-btn", type: "button", "aria-label": "Close", svg: ICONS.close, onclick: () => closeSheet() });
  const sheet = h("article", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-title" },
    h("div", { class: "sheet-bar" }, h("span", { class: "ref" }, ref), close), body);
  layer.replaceChildren(h("div", { class: "sheet-backdrop", onclick: () => closeSheet() }), sheet);
  document.body.style.overflow = "hidden";
  close.focus();
}

function closeSheet(navigate = true) {
  if (!layer.childElementCount) return;
  layer.replaceChildren();
  document.body.style.overflow = "";
  document.title = SITE.name;
  setMeta(null);
  if (navigate && location.pathname.startsWith("/w/")) go("/" + location.search);
  lastFocus?.focus?.();
  lastFocus = null;
}

function setMeta(e) {
  const desc = document.querySelector('meta[name="description"]');
  const canon = document.querySelector('link[rel="canonical"]');
  desc.content = e ? `${e.term}: ${e.meaning}. ${SITE.variety} Énuani, Aniocha North, Delta State. Entry ${e.ref || ""} in the ${SITE.name}.` : "A living dictionary of Ezechime Énuani, the Igbo variety of Aniocha North, Delta State, Nigeria. Search in Énuani or English, hear the words, and cite them.";
  canon.href = e ? entryUrl(e) : SITE.url + "/";
  document.getElementById("entry-ld")?.remove();
  if (e) {
    const s = document.createElement("script");
    s.type = "application/ld+json"; s.id = "entry-ld";
    s.textContent = JSON.stringify({
      "@context": "https://schema.org", "@type": "DefinedTerm", name: e.term, description: e.meaning,
      termCode: e.ref, inLanguage: "ig", url: entryUrl(e),
      inDefinedTermSet: { "@type": "DefinedTermSet", name: SITE.name, url: SITE.url + "/" }
    });
    document.head.append(s);
  }
}

/* ---------- Stories ---------- */

const storyPlayer = new Audio();
let storyRun = null;
function stopStory() { storyRun = null; storyPlayer.pause(); }

function renderStories() {
  document.title = `Stories | ${SITE.name}`;
  main.replaceChildren(h("article", { class: "page wide" },
    h("h2", {}, "Stories"),
    h("p", {}, "Listen to stories, proverbs and songs in Ezechime Énuani. Each line lights up as it is spoken, with the English beneath."),
    state.stories.length ? h("div", { class: "story-cards" }, state.stories.map(st => {
      const secs = (st.lines || []).reduce((t, l) => t + (l.durationSec || 0), 0);
      return h("a", { class: "panel story-card", href: `/s/${encodeURIComponent(st.ref || st.id)}`, "data-link": true },
        h("span", { class: "story-kind" }, st.kind || "Story"),
        h("span", { class: "story-title" }, st.title),
        st.summary ? h("span", { class: "story-sum" }, st.summary) : null,
        h("span", { class: "story-meta" }, `${(st.lines || []).length} lines`, secs ? `, about ${Math.max(1, Math.round(secs / 60))} min` : "", st.speaker ? `. Told by ${st.speaker}` : ""));
    })) : h("div", { class: "panel empty" }, h("strong", {}, "Stories are coming"), h("p", {}, "The first recordings are being made."))));
}

function linkWords(text) {
  const index = new Map();
  state.entries.forEach(e => { if (!/\s/.test(e.term.trim())) index.set(plain(e.term), e); });
  return text.split(/(\s+)/).map(tok => {
    const key = plain(tok.replace(/[.,!?;:“”"'()]/g, ""));
    const e = key && index.get(key);
    return e ? h("a", { class: "story-word", href: `/w/${encodeURIComponent(e.ref || e.id)}`, "data-link": true, title: e.meaning }, tok) : tok;
  });
}

function renderStory(ref) {
  const st = state.stories.find(x => x.ref === ref || x.id === ref);
  if (!st) { main.replaceChildren(h("article", { class: "page" }, h("h2", {}, "Story not found"), h("p", {}, h("a", { href: "/stories", "data-link": true }, "See all stories")))); return; }
  document.title = `${st.title} | ${SITE.name}`;
  const lines = st.lines || [];
  let showEn = true;
  const rows = lines.map((l, i) => h("li", { class: "story-line", "data-i": i },
    h("button", { class: "line-play", type: "button", "aria-label": `Play line ${i + 1}`, disabled: !l.clipId, svg: ICONS.play, onclick: () => play(i) }),
    h("div", {}, h("p", { class: "line-ig", lang: "ig" }, linkWords(l.text)), h("p", { class: "line-en" }, l.translation))));
  const list = h("ol", { class: "story-lines" }, rows);
  const playAll = h("button", { class: "btn", type: "button" }, h("span", { svg: ICONS.play }), "Play the story");
  const enToggle = h("button", { class: "btn secondary", type: "button", "aria-pressed": "true" }, "Hide English");
  enToggle.addEventListener("click", () => { showEn = !showEn; list.classList.toggle("no-en", !showEn); enToggle.textContent = showEn ? "Hide English" : "Show English"; enToggle.setAttribute("aria-pressed", String(showEn)); });

  function mark(i) {
    rows.forEach((r, j) => r.classList.toggle("is-current", j === i));
    if (i != null) rows[i]?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  }
  async function play(i) {
    const run = storyRun = {};
    playAll.replaceChildren(h("span", { svg: ICONS.pause }), "Pause");
    for (let k = i; k < lines.length; k++) {
      if (storyRun !== run) return;
      if (!lines[k].clipId) continue;
      mark(k);
      try {
        storyPlayer.src = await audioUrl(lines[k].clipId);
        await storyPlayer.play();
        await new Promise((res, rej) => { storyPlayer.onended = res; storyPlayer.onerror = rej; storyPlayer.onpause = () => { if (storyRun !== run) res(); }; });
      } catch { toast("A line could not be played. Check your connection."); break; }
    }
    if (storyRun === run) { storyRun = null; mark(null); }
    playAll.replaceChildren(h("span", { svg: ICONS.play }), "Play the story");
  }
  playAll.addEventListener("click", () => { if (storyRun) { stopStory(); mark(null); playAll.replaceChildren(h("span", { svg: ICONS.play }), "Play the story"); } else play(0); });

  main.replaceChildren(h("article", { class: "page wide" },
    h("p", { class: "story-back" }, h("a", { href: "/stories", "data-link": true }, "All stories")),
    h("span", { class: "story-kind" }, st.kind || "Story"),
    h("h2", {}, st.title),
    st.summary ? h("p", { class: "story-summary" }, st.summary) : null,
    h("p", { class: "story-meta" }, [st.speaker ? `Told by ${st.speaker}` : "", st.village ? `, ${st.village}` : "", st.ref ? `. ${st.ref}` : ""].join("")),
    h("div", { class: "sheet-actions story-controls" }, playAll, enToggle,
      h("button", { class: "btn quiet", type: "button", onclick: () => share(st.title, `${SITE.url}/s/${st.ref || st.id}`, "Story link copied") }, h("span", { svg: ICONS.share }), "Share")),
    h("div", { class: "panel" }, list),
    h("p", { class: "hint story-tip" }, "Tap a line to hear it. Underlined words open in the dictionary.")));
}

/* ---------- About ---------- */

function renderAbout() {
  document.title = `About | ${SITE.name}`;
  const marks = [
    ["á", "Acute accent", "High tone"],
    ["à", "Grave accent", "Low tone"],
    ["ā", "Macron", "Downstep (a high tone sung slightly lower)"],
    ["â", "Circumflex", "Falling tone"],
    ["ä, ü", "Two dots above", "Kept exactly as the community writes it. Its sound in Ezechime is being confirmed with speakers."],
    ["ã", "Tilde", "Kept exactly as the community writes it. Its sound in Ezechime is being confirmed with speakers."],
    ["r͟l", "Joined r and l", "A single Ezechime sound, written as r and l joined by a line under."]
  ];
  main.replaceChildren(h("article", { class: "page" },
    h("h2", {}, "About the dictionary"),
    h("p", {}, `The ${SITE.name} records the Énuani spoken in Ezechime, Aniocha North, Delta State, Nigeria. Énuani is a dialect of Igbo and the everyday language of the Aniocha and Oshimili areas.`),
    h("p", {}, `It was started and is compiled by ${SITE.compiler} of ${SITE.place}, with words given and checked by members of the community. It is a living record: words, recordings and stories are added as they are collected.`),
    h("h3", { id: "spelling" }, "Spelling guide"),
    h("p", {}, "Énuani is a tonal language: a word can change meaning with its tone alone. Every word is written the Ezechime way, exactly as the community speaks and writes it. Search ignores accent marks, so you can type a word with or without them."),
    h("p", {}, "The marks used in Ezechime writing are listed below. Their sounds are being recorded and confirmed with speakers, and this guide will grow as that work continues."),
    h("div", { class: "panel" }, h("table", { class: "marks" },
      h("thead", {}, h("tr", {}, h("th", {}, "Mark"), h("th", {}, "Name"), h("th", {}, "What it shows"))),
      h("tbody", {}, marks.map(r => h("tr", {}, r.map(c => h("td", {}, c))))))),
    h("h3", { id: "cite" }, "How to cite"),
    h("p", {}, "Every word has a permanent reference number, such as EZ-0001, and its own web address. Open any word and choose Cite this word for a ready-made citation. To cite the whole dictionary:"),
    h("div", { class: "panel" }, h("p", { class: "cite-text" }, `${SITE.compilerCitation} (Comp.). (${SITE.founded}–). ${SITE.name}. ${SITE.url}`)),
    h("h3", { id: "licence" }, "Reuse and licence"),
    h("p", {}, "Words and meanings are shared under the Creative Commons Attribution-NonCommercial 4.0 licence (CC BY-NC 4.0). Schools, researchers, families and anyone else may copy, adapt and share them for non-commercial purposes, as long as they credit the dictionary and its compiler. Commercial use, including by companies building products or AI systems, needs written permission from the compiler. Recordings belong to the speakers who gave them with consent, and are shared on the same terms unless marked otherwise. Some culturally sensitive material is kept for the community only."),
    h("div", { class: "sheet-actions" },
      h("button", { class: "btn secondary", type: "button", onclick: downloadCsv }, h("span", { svg: ICONS.download }), "Download all words (CSV)"),
      h("a", { class: "btn quiet", href: SITE.licenceUrl, rel: "license" }, "Read the licence")),
    h("h3", {}, "Contribute"),
    h("p", {}, "If you speak Ezechime Énuani, your words and your voice can help. ", h("a", { href: "/contribute", "data-link": true }, "Send a word"), " for review, or contact the compiler to record with the team.")
  ));
}

function downloadCsv() {
  const cols = ["ref", "term", "variants", "partOfSpeech", "meaning", "category", "number", "tone", "notes"];
  const esc = v => `"${String(Array.isArray(v) ? v.join("; ") : v ?? "").replace(/"/g, '""')}"`;
  const rows = [cols.join(","), ...[...state.entries].sort(compareEntries).map(e => cols.map(c => esc(e[c])).join(","))];
  const blob = new Blob(["﻿" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = h("a", { href: URL.createObjectURL(blob), download: "ezechime-enuani-dictionary.csv" });
  document.body.append(a); a.click(); a.remove();
}

/* ---------- Contribute ---------- */

// Team members add words straight to the dictionary: no review, no consent form, credited to them.
function renderAddDirect() {
  document.title = `Add a word | ${SITE.name}`;
  const status = h("p", { class: "status-line", role: "status" });
  const submit = h("button", { class: "btn", type: "submit" }, "Add to the dictionary");
  const numField = h("div", { class: "field", hidden: true }, h("label", { for: "a-num" }, "Number it stands for"), h("input", { id: "a-num", name: "number", maxlength: 20, inputmode: "numeric" }));
  const cat = h("select", { id: "a-cat", name: "category", required: true }, h("option", { value: "" }, "Choose a category"), CATEGORIES.map(c => h("option", {}, c)));
  cat.addEventListener("change", () => { numField.hidden = cat.value !== "Numbers"; });
  const form = h("form", { class: "form-grid two", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "a-word" }, "Énuani word"), h("input", { id: "a-word", name: "word", maxlength: 120, lang: "ig", autofocus: true })),
    h("div", { class: "field" }, h("label", { for: "a-meaning" }, "English word"), h("input", { id: "a-meaning", name: "meaning", maxlength: 500 })),
    h("div", { class: "field span-2" }, charPad({ compact: true })),
    h("div", { class: "field" }, h("label", { for: "a-cat" }, "Category"), cat),
    numField,
    h("div", { class: "field span-2" }, h("label", { for: "a-notes" }, "Meaning"), h("span", { class: "hint" }, "Optional. What it means or how it is used."), h("textarea", { id: "a-notes", name: "notes", maxlength: 2000 })),
    h("div", { class: "span-2" }, submit, status));
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const fd = new FormData(form), val = k => String(fd.get(k) || "").trim();
    if (!val("word") || !val("meaning") || !val("category")) { status.className = "status-line err"; status.textContent = "Add the word, its meaning and a category."; return; }
    submit.disabled = true; status.className = "status-line"; status.textContent = "Adding…";
    try {
      const ref = await nextPublicRef();
      const data = {
        ref, term: val("word").normalize("NFC"), meaning: val("meaning"), category: val("category"), notes: val("notes"),
        ...(val("category") === "Numbers" && val("number") ? { number: val("number"), partOfSpeech: "numeral" } : {}),
        variants: [], examples: [], audio: [], source: auth.currentUser.email.toLowerCase() === OWNER_EMAIL ? SITE.compiler : auth.currentUser.email,
        createdAt: serverTimestamp(), createdBy: auth.currentUser.email.toLowerCase(), updatedAt: serverTimestamp(), updatedBy: auth.currentUser.email.toLowerCase()
      };
      await setDoc(doc(db, "entries", ref), data);
      state.entries = [...state.entries, { ...data, id: ref, variants: [], examples: [], audio: [], search: plain(data.term), searchMeaning: plain(data.meaning) }];
      form.reset(); numField.hidden = true;
      status.className = "status-line ok";
      status.replaceChildren(`Added ${data.term} as ${ref}. It is live now. `, h("a", { href: `/w/${ref}`, "data-link": true }, "Open it"), ". Add the next word.");
      form.querySelector("#a-word").focus();
    } catch (err) {
      console.error(err);
      status.className = "status-line err";
      status.textContent = String(err.code || "").includes("permission")
        ? "Not added: the database refused. The security rules in Firebase need to be published first."
        : "Not added. Check your connection and try again.";
    } finally { submit.disabled = false; }
  });
  main.replaceChildren(h("article", { class: "page" },
    h("h2", {}, "Add a word"),
    h("p", {}, "You are signed in to the team, so words you add here go live straight away, with no review and no forms. For many words at once, or recordings, use the ", h("a", { href: "/admin.html" }, "team dashboard"), "."),
    h("div", { class: "panel" }, form)));
}

async function nextPublicRef() {
  const maxKnown = Math.max(0, ...state.entries.map(e => refNumber(e.ref)));
  try {
    return await runTransaction(db, async tx => {
      const r = doc(db, "meta", "counters"), snap = await tx.get(r);
      const n = Math.max(snap.exists() ? snap.data().nextRef || 1 : 1, maxKnown + 1);
      tx.set(r, { nextRef: n + 1 }, { merge: true });
      return formatRef(n);
    });
  } catch { return formatRef(maxKnown + 1); }
}

function renderContribute() {
  if (can.edit(state.role) && !new URLSearchParams(location.search).get("correct")) return renderAddDirect();
  document.title = `Contribute a word | ${SITE.name}`;
  const p = new URLSearchParams(location.search);
  const correcting = p.get("correct") ? state.entries.find(e => e.ref === p.get("correct") || e.id === p.get("correct")) : null;
  const status = h("p", { class: "status-line", role: "status" });
  const submit = h("button", { class: "btn", type: "submit" }, correcting ? "Send correction for review" : "Send for review");
  const form = h("form", { class: "form-grid two", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "c-word" }, "Énuani word or phrase"),
      h("input", { id: "c-word", name: "word", required: true, maxlength: 100, lang: "ig", value: correcting?.term || p.get("word") || "" })),
    h("div", { class: "field span-2" }, charPad({ compact: true })),
    h("div", { class: "field" }, h("label", { for: "c-meaning" }, "Meaning in English"),
      h("input", { id: "c-meaning", name: "meaning", required: true, maxlength: 500, value: correcting?.meaning || "" })),
    h("div", { class: "field" }, h("label", { for: "c-cat" }, "Category"),
      h("select", { id: "c-cat", name: "category", required: true },
        h("option", { value: "" }, "Choose a category"), CATEGORIES.map(c => h("option", { selected: correcting?.category === c }, c)))),
    h("div", { class: "field" }, h("label", { for: "c-village" }, "Your village or quarter"), h("span", { class: "hint" }, "Optional. Helps us record where a word is used."),
      h("input", { id: "c-village", name: "village", maxlength: 100 })),
    h("div", { class: "field span-2" }, h("label", { for: "c-notes" }, correcting ? "What should be corrected?" : "Example or explanation"),
      h("span", { class: "hint" }, correcting ? "Say what is wrong and what it should be." : "Optional. A sentence using the word, or how it is used."),
      h("textarea", { id: "c-notes", name: "notes", maxlength: 1000, required: !!correcting })),
    h("div", { class: "field" }, h("label", { for: "c-name" }, "Your name"), h("span", { class: "hint" }, "Optional. Shown as credit if the word is published."),
      h("input", { id: "c-name", name: "contributorName", maxlength: 100, autocomplete: "name" })),
    h("div", { class: "field span-2" }, h("label", { class: "check" }, h("input", { type: "checkbox", name: "consent", required: true }),
      h("span", {}, "I agree that this word may be published in the dictionary and shared under CC BY-NC 4.0 (free non-commercial use, with credit)."))),
    h("div", { class: "span-2" }, submit, status)
  );
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    const val = k => String(fd.get(k) || "").trim();
    if (!val("word") || !val("meaning") || !val("category")) { status.className = "status-line err"; status.textContent = "Add the word, its meaning and a category."; return; }
    if (correcting && !val("notes")) { status.className = "status-line err"; status.textContent = "Say what should be corrected."; return; }
    if (!fd.get("consent")) { status.className = "status-line err"; status.textContent = "Tick the box to agree to publication."; return; }
    submit.disabled = true; status.className = "status-line"; status.textContent = "Sending…";
    try {
      if (!auth.currentUser) await signInAnonymously(auth);
      await addDoc(collection(db, "suggestions"), {
        kind: correcting ? "correction" : "new", entryRef: correcting?.ref || "",
        word: val("word").normalize("NFC"), meaning: val("meaning"), category: val("category"), notes: val("notes"),
        village: val("village"), contributorName: val("contributorName"), consent: true,
        status: "pending", createdAt: serverTimestamp(), createdBy: auth.currentUser.uid
      });
      form.reset();
      status.className = "status-line ok"; status.textContent = "Sent. An editor will review it before it is published. Thank you.";
    } catch (err) {
      console.error(err);
      status.className = "status-line err"; status.textContent = "Not sent. Check your connection and try again.";
    } finally { submit.disabled = false; }
  });
  main.replaceChildren(h("article", { class: "page" },
    h("h2", {}, correcting ? `Suggest a correction to ${correcting.term}` : "Contribute a word"),
    h("p", {}, correcting ? "Tell the editors what should change. They will check it with speakers before updating the entry." : "Know an Ezechime Énuani word, a different meaning, or a better example? Send it in. Editors check every word with speakers before it is published."),
    h("div", { class: "panel" }, form)));
}

/* ---------- Learn (locked until activated) ---------- */

function renderLearn() {
  document.title = `Learn | ${SITE.name}`;
  const deck = [...state.entries].filter(e => e.category !== "Native Human Names").sort(() => Math.random() - .5);
  let i = 0, flipped = false;
  const card = h("div", { class: "flash-card", "aria-live": "polite" });
  const progress = h("p", { class: "progress" });
  const flip = h("button", { class: "btn", type: "button" }, "Show meaning");
  const draw = () => {
    const e = deck[i];
    card.replaceChildren(h("div", {}, h("div", { class: "term", lang: "ig" }, e.term), flipped ? h("div", { class: "gloss" }, e.meaning) : null,
      e.audio.length ? h("div", { style: "display:grid;place-items:center;margin-top:16px" }, playButton(e.audio[0], `Play ${e.term}`)) : null));
    flip.textContent = flipped ? "Hide meaning" : "Show meaning";
    progress.textContent = `Card ${i + 1} of ${deck.length}`;
  };
  flip.onclick = () => { flipped = !flipped; draw(); };
  const next = h("button", { class: "btn secondary", type: "button", onclick: () => { i = (i + 1) % deck.length; flipped = false; draw(); } }, "Next word");
  const prev = h("button", { class: "btn quiet", type: "button", onclick: () => { i = (i - 1 + deck.length) % deck.length; flipped = false; draw(); } }, "Previous");
  draw();
  main.replaceChildren(h("article", { class: "page" }, h("h2", {}, "Flashcards"),
    h("p", {}, "Read the Énuani word, say what it means, then check."),
    h("div", { class: "panel flash" }, card, h("div", { class: "flash-controls" }, prev, flip, next), progress)));
}

/* ---------- Sharing and feedback ---------- */

$("#share-site").addEventListener("click", () => share(SITE.name, SITE.url + "/", "Dictionary link copied"));

async function share(text, url, copied) {
  try {
    if (navigator.share) { await navigator.share({ title: SITE.name, text, url }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  copy(url, copied);
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { window.prompt("Copy this:", text); }
}
let toastTimer;
function toast(msg) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}
