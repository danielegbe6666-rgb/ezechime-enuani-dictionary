// Shared data layer for the public dictionary and the admin dashboard.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, collection, getDocs, getDoc, doc, query, where } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { firebaseConfig, OWNER_EMAIL, SITE } from "./config.js";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/* ---------- Vocabulary ---------- */

export const CATEGORIES = [
  "Family", "People", "Body", "Animals", "Household", "Food", "Market days", "Time", "Nature",
  "Greetings", "Introductions", "Work and tools", "Numbers", "Actions", "Describing words",
  "Proverbs", "Native Human Names", "Other"
];

export const PARTS_OF_SPEECH = [
  ["noun", "Noun"], ["verb", "Verb"], ["adjective", "Describing word"], ["adverb", "Adverb"],
  ["pronoun", "Pronoun"], ["numeral", "Number"], ["phrase", "Phrase"], ["name", "Personal name"],
  ["interjection", "Exclamation"], ["other", "Other"]
];
export const posLabel = v => (PARTS_OF_SPEECH.find(p => p[0] === v) || [, ""])[1];

/* ---------- Text: search and sorting ---------- */

// Accent-insensitive form used for search. Strips tone marks, dots, macrons, tildes
// and diaeresis so "Nnãdí", "Nnädim" and "nnadi" all find each other.
export function plain(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’'`´]/g, "")
    .replace(/[-‐–—]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Igbo alphabet order, with digraphs treated as single letters.
const ALPHABET = ["a","b","ch","d","e","f","g","gb","gh","gw","h","i","j","k","kp","kw","l","m","n","nw","ny","o","p","r","s","sh","t","u","v","w","y","z"];
const DIGRAPHS = ALPHABET.filter(l => l.length === 2);
function letters(word) {
  const s = plain(word).replace(/[^a-z ]/g, "");
  const out = [];
  for (let i = 0; i < s.length;) {
    const two = s.slice(i, i + 2);
    if (DIGRAPHS.includes(two)) { out.push(two); i += 2; } else { out.push(s[i]); i += 1; }
  }
  return out;
}
export function sortKey(word) {
  return letters(word).map(l => l === " " ? "00" : String(ALPHABET.indexOf(l) + 1).padStart(2, "0")).join("");
}
export function initialOf(word) {
  const first = letters(word).find(l => l !== " ");
  if (!first) return "#";
  return first[0].toUpperCase() + first.slice(1);
}
export const compareEntries = (a, b) => sortKey(a.term) < sortKey(b.term) ? -1 : sortKey(a.term) > sortKey(b.term) ? 1 : 0;

/* ---------- Entries ---------- */

export const refNumber = ref => Number(String(ref || "").replace(/\D/g, "")) || 0;
export const formatRef = n => "EZ-" + String(n).padStart(4, "0");

// Bring any stored entry (old or new shape) into one shape.
export function normalizeEntry(raw, id) {
  const e = { ...raw };
  e.id = id || raw.id || raw.ref;
  e.term = String(e.term || "").trim();
  e.meaning = String(e.meaning || e.englishMeaning || "").trim();
  e.category = e.category || "Other";
  e.variants = Array.isArray(e.variants) ? e.variants : (e.variants ? String(e.variants).split(",").map(s => s.trim()).filter(Boolean) : []);
  e.examples = Array.isArray(e.examples) ? e.examples : [];
  e.audio = Array.isArray(e.audio) ? e.audio : [];
  e.search = plain([e.term, e.standardForm, ...e.variants].join(" "));
  e.searchMeaning = plain([e.meaning, e.englishMeaning, e.shortName, e.notes, e.culturalExplanation, e.category].join(" "));
  return e;
}

let seedCache = null;
export async function loadSeed() {
  if (seedCache) return seedCache;
  const res = await fetch("/data/seed-entries.json");
  const json = await res.json();
  seedCache = json.entries.map(e => normalizeEntry({ ...e, seed: true }, e.ref));
  return seedCache;
}

const CACHE_KEY = "ezd-entries-v2";
export function readCache() {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); return c && Array.isArray(c.entries) ? c : null; } catch { return null; }
}
function writeCache(entries) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), entries })); } catch { /* storage full or blocked */ }
}

export async function loadSiteSettings() {
  try { const s = await getDoc(doc(db, "settings", "site")); return s.exists() ? s.data() : {}; } catch { return {}; }
}

// Live entries from the database, with the built-in seed added until it has been imported.
export async function loadLiveEntries() {
  const [snap, site, seed] = await Promise.all([getDocs(collection(db, "entries")), loadSiteSettings(), loadSeed()]);
  const live = snap.docs.map(d => normalizeEntry(d.data(), d.id)).filter(e => e.term && e.meaning);
  let all = live;
  if (!site.seedImported) {
    const refs = new Set(live.map(e => e.ref).filter(Boolean));
    const keys = new Set(live.map(e => plain(e.term) + "|" + plain(e.meaning)));
    all = live.concat(seed.filter(s => !refs.has(s.ref) && !keys.has(plain(s.term) + "|" + plain(s.meaning))));
  }
  writeCache(all);
  return all;
}

/* ---------- Stories ---------- */

export async function loadStories() {
  try {
    const snap = await getDocs(query(collection(db, "stories"), where("published", "==", true)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.ref).localeCompare(String(a.ref)));
  } catch { return []; }
}

/* ---------- Feature switches ---------- */

export async function loadFeatureFlags() {
  try { const s = await getDoc(doc(db, "settings", "features")); return s.exists() ? (s.data().flags || {}) : {}; } catch { return {}; }
}

/* ---------- People and roles ---------- */

export async function roleOf(user) {
  if (!user || user.isAnonymous || !user.email) return "";
  const email = user.email.toLowerCase();
  if (email === OWNER_EMAIL) return "owner";
  try {
    const s = await getDoc(doc(db, "roles", email));
    if (s.exists() && user.emailVerified) return s.data().role || "";
  } catch { /* not allowed or offline */ }
  return "";
}
export const can = {
  view: r => ["owner", "admin", "editor", "reviewer", "recorder"].includes(r),
  edit: r => ["owner", "admin", "editor"].includes(r),
  record: r => ["owner", "admin", "editor", "recorder"].includes(r),
  admin: r => ["owner", "admin"].includes(r)
};

/* ---------- Audio ---------- */

const audioUrls = new Map();
export async function audioUrl(clipId, collectionName = "audio") {
  if (audioUrls.has(clipId)) return audioUrls.get(clipId);
  const s = await getDoc(doc(db, collectionName, clipId));
  if (!s.exists()) throw new Error("Recording not found.");
  const { data, mime } = s.data();
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime || "audio/wav" }));
  audioUrls.set(clipId, url);
  return url;
}

/* ---------- Citation ---------- */

export const entryUrl = e => `${SITE.url}/w/${e.ref || e.id}`;

export function citations(e, today = new Date()) {
  const accessed = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const year = e.publishedYear || SITE.founded;
  const url = entryUrl(e);
  const id = e.ref ? ` (entry ${e.ref})` : "";
  return [
    ["Credit", `${e.term} — ${SITE.name}, compiled by ${SITE.compiler}. ${url}`],
    ["APA", `${SITE.compilerCitation} (Comp.). (${year}). ${e.term}${id}. In ${SITE.name}. ${url}`],
    ["MLA", `"${e.term}." ${SITE.name}, compiled by ${SITE.compiler}, ${year}, ${url}. Accessed ${accessed}.`],
    ["Plain", `${e.term} — "${e.meaning}". ${SITE.name}${e.ref ? ", " + e.ref : ""}. ${url}`]
  ];
}

/* ---------- Press and hold ---------- */

// Calls fn after the element is held for about half a second (or right-clicked on a computer).
// The tap that ends a hold is swallowed, so holding a word does not also open it.
export function onLongPress(el, fn, ms = 550) {
  let timer = null, fired = false, x = 0, y = 0;
  const cancel = () => { clearTimeout(timer); timer = null; };
  el.addEventListener("pointerdown", e => {
    if (e.button > 0) return;
    fired = false; x = e.clientX; y = e.clientY;
    timer = setTimeout(() => { fired = true; navigator.vibrate?.(15); fn(e); }, ms);
  });
  el.addEventListener("pointermove", e => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 10) cancel(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(t => el.addEventListener(t, cancel));
  el.addEventListener("click", e => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  el.addEventListener("contextmenu", e => { e.preventDefault(); cancel(); fired = false; fn(e); });
}

// A small menu that rises from the bottom of the screen: a title and a few actions.
export function actionSheet(title, subtitle, actions) {
  document.querySelector(".action-sheet-layer")?.remove();
  const close = () => { layer.remove(); document.removeEventListener("keydown", esc); };
  const esc = e => { if (e.key === "Escape") close(); };
  const layer = h("div", { class: "action-sheet-layer" },
    h("div", { class: "sheet-backdrop", onclick: close }),
    h("div", { class: "action-sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "as-head" }, h("div", { class: "as-title", lang: "ig" }, title), subtitle ? h("div", { class: "as-sub" }, subtitle) : null),
      actions.filter(Boolean).map(a => h("button", { class: "as-btn" + (a.danger ? " danger" : ""), type: "button", onclick: () => { close(); a.run(); } }, a.label)),
      h("button", { class: "as-btn cancel", type: "button", onclick: close }, "Cancel")));
  document.body.append(layer);
  document.addEventListener("keydown", esc);
  layer.querySelector(".as-btn")?.focus();
}

/* ---------- Small DOM helper ---------- */

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "svg") el.innerHTML = v; // trusted icon markup only
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : String(kid));
  }
  return el;
}

export const ICONS = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  quote: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
};

export const SPIRAL_PATH = "M247.1 292.6 L247.3 292.0 L247.5 291.5 L247.8 291.0 L248.2 290.4 L248.6 289.9 L249.0 289.4 L249.5 289.0 L250.0 288.5 L250.6 288.1 L251.2 287.7 L251.8 287.4 L252.5 287.0 L253.2 286.7 L253.9 286.5 L254.7 286.3 L255.5 286.1 L256.3 286.0 L257.2 285.9 L258.0 285.9 L258.9 285.9 L259.8 286.0 L260.7 286.1 L261.7 286.3 L262.6 286.6 L263.5 286.9 L264.5 287.3 L265.4 287.7 L266.3 288.2 L267.2 288.7 L268.1 289.3 L268.9 290.0 L269.8 290.7 L270.6 291.5 L271.4 292.3 L272.1 293.2 L272.9 294.1 L273.5 295.1 L274.2 296.2 L274.7 297.3 L275.3 298.4 L275.8 299.6 L276.2 300.8 L276.6 302.1 L276.9 303.4 L277.1 304.7 L277.3 306.1 L277.4 307.5 L277.4 308.9 L277.3 310.3 L277.2 311.8 L277.0 313.2 L276.8 314.7 L276.4 316.2 L276.0 317.6 L275.5 319.1 L274.9 320.6 L274.2 322.0 L273.4 323.4 L272.6 324.8 L271.7 326.2 L270.7 327.5 L269.6 328.8 L268.4 330.1 L267.2 331.3 L265.9 332.5 L264.5 333.6 L263.1 334.6 L261.6 335.6 L260.0 336.6 L258.4 337.4 L256.7 338.2 L254.9 338.9 L253.1 339.5 L251.3 340.0 L249.4 340.5 L247.4 340.9 L245.5 341.1 L243.5 341.3 L241.4 341.4 L239.4 341.3 L237.3 341.2 L235.3 341.0 L233.2 340.6 L231.1 340.2 L229.0 339.6 L227.0 339.0 L224.9 338.2 L222.9 337.3 L220.9 336.3 L218.9 335.3 L217.0 334.1 L215.1 332.8 L213.3 331.4 L211.5 329.9 L209.8 328.3 L208.1 326.6 L206.5 324.8 L205.0 322.9 L203.6 320.9 L202.3 318.9 L201.0 316.8 L199.9 314.6 L198.8 312.3 L197.9 309.9 L197.0 307.5 L196.3 305.1 L195.7 302.6 L195.2 300.0 L194.8 297.4 L194.6 294.8 L194.5 292.1 L194.5 289.4 L194.6 286.7 L194.9 284.0 L195.3 281.3 L195.8 278.6 L196.5 275.8 L197.3 273.2 L198.3 270.5 L199.3 267.9 L200.6 265.3 L201.9 262.7 L203.4 260.2 L205.0 257.7 L206.7 255.4 L208.6 253.0 L210.6 250.8 L212.7 248.7 L214.9 246.6 L217.3 244.6 L219.7 242.8 L222.2 241.0 L224.9 239.4 L227.6 237.8 L230.4 236.4 L233.4 235.2 L236.3 234.0 L239.4 233.0 L242.5 232.2 L245.7 231.5 L248.9 230.9 L252.2 230.5 L255.5 230.2 L258.8 230.2 L262.2 230.2 L265.5 230.4 L268.9 230.8 L272.3 231.4 L275.7 232.1 L279.0 233.0 L282.3 234.1 L285.6 235.3 L288.8 236.6 L292.0 238.2 L295.1 239.9 L298.2 241.7 L301.2 243.8 L304.1 245.9 L306.9 248.2 L309.6 250.7 L312.2 253.3 L314.7 256.0 L317.0 258.9 L319.3 261.9 L321.4 265.0 L323.4 268.3 L325.2 271.6 L326.8 275.0 L328.4 278.6 L329.7 282.2 L330.9 285.9 L331.9 289.7 L332.7 293.5 L333.4 297.4 L333.8 301.3 L334.1 305.3 L334.2 309.3 L334.1 313.3 L333.8 317.4 L333.3 321.4 L332.6 325.4 L331.7 329.4 L330.7 333.4 L329.4 337.4 L327.9 341.3 L326.3 345.1 L324.4 348.9 L322.4 352.6 L320.2 356.2 L317.8 359.7 L315.2 363.2 L312.4 366.5 L309.5 369.7 L306.4 372.7 L303.2 375.7 L299.8 378.5 L296.3 381.1 L292.6 383.6 L288.8 385.9 L284.8 388.0 L280.8 390.0 L276.7 391.7 L272.4 393.3 L268.1 394.7 L263.6 395.9 L259.2 396.8 L254.6 397.6 L250.0 398.1 L245.4 398.5 L240.7 398.6 L236.0 398.4 L231.3 398.1 L226.6 397.5 L221.9 396.7 L217.2 395.7 L212.6 394.5 L208.0 393.0 L203.5 391.3 L199.0 389.4 L194.6 387.2 L190.3 384.9 L186.1 382.3 L182.0 379.6 L178.1 376.6 L174.2 373.4 L170.5 370.1 L167.0 366.5 L163.6 362.8 L160.4 358.9 L157.3 354.8 L154.5 350.6 L151.8 346.2 L149.3 341.7 L147.1 337.1 L145.0 332.3 L143.2 327.4 L141.6 322.4 L140.2 317.4 L139.1 312.2 L138.2 307.0 L137.6 301.8 L137.2 296.5 L137.0 291.1 L137.2 285.7 L137.5 280.4 L138.2 275.0 L139.0 269.6 L140.2 264.3 L141.6 259.0 L143.2 253.8 L145.1 248.6 L147.3 243.5 L149.7 238.5 L152.3 233.6 L155.2 228.9 L158.4 224.2 L161.7 219.7 L165.3 215.3 L169.1 211.1 L173.1 207.0 L177.3 203.2 L181.7 199.5 L186.3 196.0 L191.0 192.7 L196.0 189.7 L201.0 186.9 L206.3 184.3 L211.6 181.9 L217.1 179.8 L222.7 178.0 L228.4 176.4 L234.2 175.1 L240.1 174.1 L246.0 173.3 L252.0 172.8 L258.0 172.7 L264.0 172.7 L270.1 173.1 L276.1 173.8 L282.2 174.7 L288.2 176.0 L294.1 177.5 L300.0 179.3 L305.8 181.4 L311.5 183.8 L317.2 186.4 L322.7 189.4 L328.1 192.6 L333.3 196.0 L338.4 199.7 L343.3 203.7 L348.1 207.9 L352.6 212.3 L357.0 217.0 L361.1 221.9 L365.1 227.0 L368.7 232.3 L372.2 237.7 L375.4 243.4 L378.3 249.2";
export const MARK_SVG = `<svg class="mark" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="var(--indigo-deep)"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${SPIRAL_PATH}" stroke="#fff" stroke-width="30"/><path d="M262 128 L318 74" stroke="var(--kola)" stroke-width="34"/></g></svg>`;
