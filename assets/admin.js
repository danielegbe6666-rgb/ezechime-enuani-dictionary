// Team dashboard: words, recordings, suggestions, feature switchboard, data, team, activity.
import {
  onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, setPersistence, browserLocalPersistence, signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, getDocs, getDoc, doc, setDoc, updateDoc, deleteDoc, addDoc, query, where, orderBy, limit,
  serverTimestamp, runTransaction, writeBatch, arrayUnion
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import {
  auth, db, h, ICONS, onLongPress, actionSheet, MARK_SVG, CATEGORIES, PARTS_OF_SPEECH, plain, compareEntries, normalizeEntry, loadSeed,
  loadSiteSettings, roleOf, can, audioUrl, refNumber, formatRef
} from "./core.js";
import { FEATURES, metrics } from "./features.js";
import { startRecording, blobToBase64, MAX_SECONDS, micProblem, isSilent, SILENT_HINT, levelLabel, encodeWav } from "./recorder.js";
import { SITE, OWNER_EMAIL } from "./config.js";
import { mountTextSize } from "./textsize.js";
import { charPad } from "./charpad.js";
mountTextSize(document.getElementById("textsize"));

const $ = s => document.querySelector(s);
const app = $("#app"), layer = $("#layer"), who = $("#who");
$("#brand-mark").innerHTML = MARK_SVG;

const S = { user: null, role: "", tab: "words", entries: [], suggestions: [], flags: {}, team: [], site: {}, q: "", filter: "all" };
const me = () => (S.user?.email || "").toLowerCase();

await setPersistence(auth, browserLocalPersistence);

/* ---------- Sign in ---------- */

onAuthStateChanged(auth, async user => {
  S.user = user && !user.isAnonymous ? user : null;
  S.role = await roleOf(S.user);
  renderWho();
  if (!S.user) return renderLogin();
  if (!can.view(S.role)) return renderNoAccess();
  document.body.classList.add("is-team");
  await loadAll();
  render();
  // Opened from "Edit word" on the public site: go straight to that word.
  const editRef = new URLSearchParams(location.search).get("edit");
  if (editRef) {
    history.replaceState({}, "", "/admin.html");
    const target = S.entries.find(x => x.ref === editRef || x.id === editRef);
    if (target) openEditor(target);
  }
});

function renderWho() {
  who.replaceChildren();
  if (!S.user) return;
  who.append(h("span", { class: "hide-sm" }, h("b", {}, S.user.email), S.role ? ` (${roleName(S.role)})` : ""),
    h("a", { class: "btn quiet", href: "/" }, "View site"),
    h("button", { class: "btn secondary", type: "button", onclick: async () => { await signOut(auth); } }, "Sign out"));
}
const roleName = r => ({ owner: "founding administrator", admin: "administrator", editor: "editor", reviewer: "reviewer", recorder: "recorder" }[r] || r);

function renderLogin(mode = "signin") {
  const status = h("p", { class: "status-line", role: "status" });
  const email = h("input", { id: "l-email", type: "email", autocomplete: "email", required: true });
  const pass = h("input", { id: "l-pass", type: "password", autocomplete: mode === "signin" ? "current-password" : "new-password", required: true, minlength: 8 });
  const submit = h("button", { class: "btn", type: "submit" }, mode === "signin" ? "Sign in" : "Create account");
  const form = h("form", { class: "form-grid" },
    h("div", { class: "field" }, h("label", { for: "l-email" }, "Email"), email),
    h("div", { class: "field" }, h("label", { for: "l-pass" }, "Password"), mode === "create" ? h("span", { class: "hint" }, "At least 8 characters.") : null, pass),
    h("div", {}, submit), status,
    mode === "signin"
      ? h("p", { class: "hint" }, h("button", { class: "link-btn", type: "button", onclick: () => reset(email.value) }, "Forgot your password?"), " · ",
        h("button", { class: "link-btn", type: "button", onclick: () => renderLogin("create") }, "Invited to the team? Create your account"))
      : h("p", { class: "hint" }, h("button", { class: "link-btn", type: "button", onclick: () => renderLogin("signin") }, "Back to sign in")));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    submit.disabled = true; status.className = "status-line"; status.textContent = mode === "signin" ? "Signing in…" : "Creating your account…";
    try {
      if (mode === "signin") await signInWithEmailAndPassword(auth, email.value.trim(), pass.value);
      else { const c = await createUserWithEmailAndPassword(auth, email.value.trim(), pass.value); await sendEmailVerification(c.user); }
    } catch (err) {
      status.className = "status-line err";
      const c = err.code || "";
      status.textContent =
        c === "auth/operation-not-allowed" ? "Email and password sign-in is switched off. In Firebase, open Authentication, then Sign-in method, and enable Email/Password."
        : c === "auth/too-many-requests" ? "Too many tries. Wait a few minutes, or reset your password with Forgot your password."
        : c === "auth/network-request-failed" ? "No connection. Check your internet and try again."
        : c === "auth/invalid-email" ? "That email address is not written correctly."
        : c === "auth/user-disabled" ? "This account has been switched off in Firebase Authentication."
        : c === "auth/email-already-in-use" ? "This email already has an account. Sign in instead, or use Forgot your password."
        : c === "auth/weak-password" ? "Choose a password of at least 8 characters."
        : mode === "signin" ? "Email or password is not right, or there is no account for this email yet. Use Forgot your password to set a new one."
        : "Could not create the account (" + (c || err.message) + ").";
    } finally { submit.disabled = false; }
  });
  async function reset(addr) {
    if (!addr) { status.className = "status-line err"; status.textContent = "Type your email first, then choose Forgot your password."; return; }
    try { await sendPasswordResetEmail(auth, addr.trim()); status.className = "status-line ok"; status.textContent = "If that email has an account, a reset link is on its way."; }
    catch { status.className = "status-line err"; status.textContent = "Could not send the reset email. Check the address."; }
  }
  app.replaceChildren(h("section", { class: "panel login" },
    h("h1", {}, mode === "signin" ? "Team sign in" : "Create your team account"),
    h("p", {}, mode === "signin" ? "For the people who look after the dictionary." : "Use the email address the administrator added to the team."),
    form));
}

function renderNoAccess() {
  const verify = S.user && !S.user.emailVerified;
  app.replaceChildren(h("section", { class: "panel login" },
    h("h1", {}, verify ? "Confirm your email" : "No access yet"),
    h("p", {}, verify
      ? `We sent a confirmation link to ${S.user.email}. Open it, then come back and refresh this page.`
      : `${S.user.email} is not on the team yet. Ask the administrator to add this email in Team, then refresh this page.`),
    h("div", { class: "sheet-actions" },
      verify ? h("button", { class: "btn secondary", type: "button", onclick: async ev => { await sendEmailVerification(S.user); ev.target.textContent = "Link sent"; } }, "Send the link again") : null,
      h("button", { class: "btn", type: "button", onclick: () => location.reload() }, "Refresh"))));
}

/* ---------- Data loading ---------- */

async function loadAll() {
  app.replaceChildren(h("p", { class: "status-line" }, "Loading the dictionary…"));
  const tasks = [
    getDocs(collection(db, "entries")),
    getDocs(collection(db, "private_entries")).catch(() => ({ docs: [] })),
    loadSiteSettings(),
    loadSeed(),
    getDoc(doc(db, "settings", "features")).catch(() => null),
    getDocs(query(collection(db, "suggestions"), where("status", "==", "pending"))).catch(() => ({ docs: [] })),
    can.admin(S.role) ? getDocs(collection(db, "roles")).catch(() => ({ docs: [] })) : { docs: [] }
  ];
  const [pub, priv, site, seed, feat, sugg, roles] = await Promise.all(tasks);
  S.site = site;
  const live = [
    ...pub.docs.map(d => ({ ...normalizeEntry(d.data(), d.id), coll: "entries", inDb: true })),
    ...priv.docs.map(d => ({ ...normalizeEntry(d.data(), d.id), coll: "private_entries", inDb: true }))
  ];
  const refs = new Set(live.map(e => e.ref).filter(Boolean));
  const keys = new Set(live.map(e => plain(e.term) + "|" + plain(e.meaning)));
  const pending = site.seedImported ? [] : seed.filter(s => !refs.has(s.ref) && !keys.has(plain(s.term) + "|" + plain(s.meaning))).map(s => ({ ...s, coll: "entries", inDb: false }));
  S.entries = live.concat(pending);
  S.flags = feat?.exists?.() ? feat.data().flags || {} : {};
  S.suggestions = sugg.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
  S.team = roles.docs.map(d => ({ email: d.id, ...d.data() }));
}

async function audit(action, target = "", details = "") {
  try { await addDoc(collection(db, "audit"), { actor: me(), action, target, details: String(details).slice(0, 500), at: serverTimestamp() }); }
  catch (e) { console.warn("Activity log not written", e); }
}

/* ---------- Shell ---------- */

function render() {
  const tabs = [
    ["words", "Words", S.entries.length, can.view],
    ["record", "Record", null, can.record],
    ["stories", "Stories", null, can.edit],
    ["suggestions", "Suggestions", S.suggestions.length, can.view],
    ["features", "Future features", null, can.view],
    ["data", "Data and backup", null, can.admin],
    ["team", "Team", null, can.admin],
    ["activity", "Activity", null, can.admin]
  ].filter(t => t[3](S.role));
  if (!tabs.some(t => t[0] === S.tab)) S.tab = "words";
  const bar = h("div", { class: "tabs", role: "tablist" }, tabs.map(([id, label, n]) =>
    h("button", { role: "tab", type: "button", "aria-selected": String(S.tab === id), onclick: () => { S.tab = id; render(); } },
      label, n != null && (id !== "suggestions" || n) ? h("span", { class: id === "suggestions" ? "badge" : "badge quiet" }, n) : null)));
  const view = { words: viewWords, record: viewStudio, stories: viewStories, suggestions: viewSuggestions, features: viewFeatures, data: viewData, team: viewTeam, activity: viewActivity }[S.tab]();
  app.replaceChildren(bar, view);
}

/* ---------- Words ---------- */

function viewWords() {
  const box = h("div");
  const search = h("input", { class: "input", type: "search", placeholder: "Search words or meanings", value: S.q, "aria-label": "Search words" });
  const filter = h("select", { class: "input", "aria-label": "Show" },
    [["all", "All words"], ["no-audio", "Needs a recording"], ["no-example", "Needs an example"], ["not-imported", "Built-in, not yet in database"], ["private", "Community only"]]
      .map(([v, l]) => h("option", { value: v, selected: S.filter === v }, l)));
  const draw = () => {
    const q = plain(S.q);
    const list = S.entries.filter(e => {
      if (S.filter === "no-audio" && e.audio.length) return false;
      if (S.filter === "no-example" && e.examples.length) return false;
      if (S.filter === "not-imported" && e.inDb) return false;
      if (S.filter === "private" && e.coll !== "private_entries") return false;
      return !q || e.search.includes(q) || e.searchMeaning.includes(q) || (e.ref || "").toLowerCase().includes(q);
    }).sort(compareEntries);
    box.replaceChildren(h("div", { class: "panel tight" }, h("table", { class: "table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Word"), h("th", {}, "Meaning"), h("th", { class: "hide-sm" }, "Category"), h("th", { class: "hide-sm" }, "Reference"), h("th", {}, "Sound"))),
      h("tbody", {}, list.map(e => withHold(e, h("tr", { class: "clickable", tabindex: 0, onclick: () => openEditor(e), onkeydown: ev => ev.key === "Enter" && openEditor(e) },
        h("td", {}, h("span", { class: "term", lang: "ig" }, e.term), e.coll === "private_entries" ? [" ", h("span", { class: "tag red" }, "Community only")] : null),
        h("td", {}, e.meaning),
        h("td", { class: "hide-sm muted" }, e.category),
        h("td", { class: "hide-sm muted" }, e.ref || h("span", { class: "tag warn" }, "No number"), e.inDb ? null : [" ", h("span", { class: "tag" }, "Built-in")]),
        h("td", {}, e.audio.length ? h("span", { class: "tag ok" }, e.audio.length === 1 ? "1 recording" : `${e.audio.length} recordings`)
          : can.record(S.role) && e.inDb ? h("button", { class: "btn quiet", type: "button", onclick: ev => { ev.stopPropagation(); studio.filter = "missing"; studio.cat = ""; S.tab = "record"; const list = S.entries.filter(x => x.inDb && !x.audio.length).sort(compareEntries); studio.pos = Math.max(0, list.indexOf(e)); render(); } }, h("span", { svg: ICONS.mic }), "Record")
          : h("span", { class: "muted" }, "None")))))))));
    if (!list.length) box.append(h("p", { class: "empty" }, "No words match."));
  };
  search.addEventListener("input", () => { S.q = search.value; draw(); });
  filter.addEventListener("change", () => { S.filter = filter.value; draw(); });
  const m = metrics(S.entries, S.team);
  const out = h("div", {},
    h("div", { class: "toolbar" }, search, filter, h("span", { class: "spacer" }),
      can.edit(S.role) ? h("button", { class: "btn secondary", type: "button", onclick: () => openBulk() }, "Add many words") : null,
      can.edit(S.role) ? h("button", { class: "btn", type: "button", onclick: () => openEditor(null) }, h("span", { svg: ICONS.plus }), "Add a word") : null),
    h("p", { class: "summary" },
      h("span", {}, h("b", {}, S.entries.length), " words"),
      h("span", {}, h("b", {}, m.audioWords), " with sound"),
      h("span", {}, h("b", {}, m.examples), " example sentences"),
      h("span", {}, h("b", {}, S.entries.filter(e => !e.inDb).length), " built-in words not yet in the database")),
    box);
  draw();
  return out;
}

// Hold a row to get Edit and Delete.
function withHold(e, tr) {
  onLongPress(tr, () => actionSheet(e.term, `${e.meaning} (${e.ref || "no number"})`, [
    { label: "Edit word", run: () => openEditor(e) },
    can.admin(S.role) && e.inDb ? { label: "Delete word", danger: true, run: () => deleteEntry(e) } : null
  ]));
  return tr;
}

async function deleteEntry(e) {
  if (!confirm(`Delete “${e.term}” (${e.ref || "no number"}) and its recordings permanently? Exports and backups made before now still hold a copy.`)) return false;
  try {
    for (const a of e.audio) await deleteDoc(doc(db, e.coll === "private_entries" ? "private_audio" : "audio", a.clipId)).catch(() => {});
    await deleteDoc(doc(db, e.coll, e.id));
    await audit("delete-word", e.ref || e.id, e.term);
    closeEditor(); await loadAll(); render();
    return true;
  } catch (err) { alert("Not deleted: " + friendly(err)); return false; }
}

/* ---------- Editor ---------- */

function openEditor(entry, fromSuggestion = null) {
  const e = entry || { term: "", meaning: "", category: "", variants: [], examples: [], audio: [], coll: "entries", inDb: false, isNew: true };
  const pre = fromSuggestion && !entry ? { term: fromSuggestion.word, meaning: fromSuggestion.meaning, category: fromSuggestion.category, notes: fromSuggestion.notes, village: fromSuggestion.village, source: fromSuggestion.contributorName } : {};
  const v = k => pre[k] ?? e[k] ?? "";
  const editable = can.edit(S.role);
  const input = (id, label, val, attrs = {}) => h("div", { class: "field" + (attrs.wide ? " span-2" : "") }, h("label", { for: id }, label), attrs.hint ? h("span", { class: "hint" }, attrs.hint) : null,
    h(attrs.area ? "textarea" : "input", { id, value: val || "", maxlength: attrs.max || 500, lang: attrs.lang, disabled: !editable, rows: attrs.area ? 3 : null }));
  const cat = h("select", { id: "f-category", disabled: !editable }, h("option", { value: "" }, "Choose a category"),
    [...new Set([...CATEGORIES, ...S.entries.map(x => x.category)])].map(c => h("option", { selected: v("category") === c }, c)));
  const newCat = h("input", { id: "f-newcat", maxlength: 60, placeholder: "Or type a new category", disabled: !editable });
  const pos = h("select", { id: "f-pos", disabled: !editable }, h("option", { value: "" }, "Not set"), PARTS_OF_SPEECH.map(([val, l]) => h("option", { value: val, selected: v("partOfSpeech") === val }, l)));
  const vis = h("select", { id: "f-vis", disabled: !can.admin(S.role) },
    h("option", { value: "entries", selected: e.coll === "entries" }, "Public"),
    h("option", { value: "private_entries", selected: e.coll === "private_entries" }, "Community only (team can see, public cannot)"));

  const nameFields = h("div", { class: "form-grid two span-2" },
    h("div", { class: "field" }, h("label", { for: "f-gender" }, "Gender of the name"),
      h("select", { id: "f-gender", disabled: !editable }, [["", "Not set"], ["M", "Male"], ["F", "Female"], ["U", "Unisex"]].map(([val, l]) => h("option", { value: val, selected: String(v("gender")).toUpperCase().startsWith(val) && val }, l)))),
    input("f-short", "Short form of the name", v("shortName"), { max: 60, lang: "ig" }),
    input("f-purpose", "Why the name is given", v("originalPurpose"), { area: true, wide: true, max: 1000 }),
    input("f-english", "Closest English meaning", v("englishMeaning"), { area: true, wide: true, max: 1000 }));
  const numberField = input("f-number", "Number it stands for", v("number") === "" ? "" : String(v("number")), { max: 20, hint: "For number words only, for example 7 or 20." });
  const toggleNames = () => {
    const c = newCat.value.trim() || cat.value;
    nameFields.hidden = c !== "Native Human Names";
    if (c === "Native Human Names" && typeof more !== "undefined") more.open = true;
    numberField.hidden = c !== "Numbers";
  };
  cat.addEventListener("change", toggleNames); newCat.addEventListener("input", toggleNames);

  const examplesBox = h("div");
  const addExample = (x = { text: "", translation: "" }) => {
    const rowEl = h("div", { class: "example-row" },
      h("input", { class: "input ex-text", value: x.text, placeholder: "Sentence in Énuani", lang: "ig", "aria-label": "Sentence in Énuani", disabled: !editable }),
      h("input", { class: "input ex-tr", value: x.translation, placeholder: "English translation", "aria-label": "English translation", disabled: !editable }),
      editable ? h("button", { class: "icon-btn", type: "button", "aria-label": "Remove example", svg: ICONS.close, onclick: () => rowEl.remove() }) : h("span"));
    examplesBox.append(rowEl);
  };
  e.examples.forEach(addExample);

  const status = h("p", { class: "status-line", role: "status" });
  // The essentials first; everything else waits, folded away, under More details.
  const more = h("details", { class: "more span-2" },
    h("summary", {}, "More details (optional)"),
    h("div", { class: "form-grid two" },
      input("f-variants", "Other spellings", (e.variants || []).join(", "), { max: 300, lang: "ig", hint: "Separate with commas." }),
      h("div", { class: "field" }, h("label", { for: "f-pos" }, "Part of speech"), pos),
      input("f-tone", "Tone pattern", v("tone"), { max: 60, hint: "For example H-L or high-low." }),
      input("f-village", "Village or quarter", v("village"), { max: 100 }),
      input("f-source", "Given by", v("source"), { max: 200, hint: "The person to credit. Leave empty if it is you." }),
      h("div", { class: "field" }, h("label", { for: "f-vis" }, "Who can see this word"), vis),
      nameFields,
      input("f-cultural", "Culture and history", v("culturalExplanation"), { area: true, wide: true, max: 2000, hint: "Beliefs, customs or history behind the word or name." }),
      h("div", { class: "field span-2" }, h("span", { class: "label" }, "Example sentences"), examplesBox,
        editable ? h("div", {}, h("button", { class: "btn quiet", type: "button", onclick: () => addExample() }, h("span", { svg: ICONS.plus }), "Add an example")) : null)));
  const form = h("form", { class: "form-grid two" },
    input("f-term", "Énuani word", v("term"), { max: 120, lang: "ig" }),
    input("f-meaning", "English word", v("meaning"), { max: 500 }),
    input("f-notes", "Meaning", v("notes"), { area: true, wide: true, max: 2000, hint: "Optional. What it means or how it is used." }),
    h("div", { class: "field" }, h("label", { for: "f-category" }, "Category"), cat, newCat),
    numberField,
    more
  );
  toggleNames();

  const recBox = h("div");
  const drawAudio = () => recBox.replaceChildren(recorderUi(e, drawAudio, status));
  drawAudio();

  const save = h("button", { class: "btn", type: "button", disabled: !editable }, e.isNew ? "Publish word" : "Save changes");
  save.addEventListener("click", async () => {
    const val = id => (form.querySelector("#" + id)?.value || "").trim();
    const category = val("f-newcat") || val("f-category");
    if (!val("f-term") || !val("f-meaning") || !category) { status.className = "status-line err"; status.textContent = "Add the Énuani word, the English word and a category."; return; }
    const data = {
      term: val("f-term").normalize("NFC"), meaning: val("f-meaning"), category,
      variants: val("f-variants").split(",").map(s => s.trim().normalize("NFC")).filter(Boolean),
      partOfSpeech: val("f-pos") || (category === "Native Human Names" ? "name" : ""),
      tone: val("f-tone"), village: val("f-village"), source: val("f-source"),
      culturalExplanation: val("f-cultural"), notes: val("f-notes"),
      examples: [...examplesBox.querySelectorAll(".example-row")].map(r => ({ text: r.querySelector(".ex-text").value.trim(), translation: r.querySelector(".ex-tr").value.trim() })).filter(x => x.text),
      updatedAt: serverTimestamp(), updatedBy: me()
    };
    if (category === "Numbers") data.number = val("f-number");
    if (category === "Native Human Names") Object.assign(data, { gender: val("f-gender"), shortName: val("f-short"), originalPurpose: val("f-purpose"), englishMeaning: val("f-english") });
    save.disabled = true; status.className = "status-line"; status.textContent = "Saving…";
    try {
      const saved = await saveEntry(e, data, vis.value);
      if (e.pendingTake) {
        status.textContent = "Saving the recording…";
        const w = e.pendingWho, t = e.pendingTake;
        const coll = vis.value === "private_entries" ? "private_audio" : "audio";
        const meta = { speaker: w.speaker, village: w.village, durationSec: t.durationSec, sampleRate: t.sampleRate, recordedAt: new Date().toISOString() };
        const clipId = await storeClip(t, { ref: saved.ref, ...meta }, coll);
        await updateDoc(doc(db, vis.value, saved.id), { audio: arrayUnion({ clipId, ...meta }) });
        delete e.pendingTake;
      }
      if (fromSuggestion) {
        await updateDoc(doc(db, "suggestions", fromSuggestion.id), { status: "approved", reviewedAt: serverTimestamp(), reviewedBy: me(), entryRef: saved.ref || "" });
        await audit("approve-suggestion", saved.ref, fromSuggestion.word);
      }
      status.className = "status-line ok"; status.textContent = e.isNew ? `Published as ${saved.ref}.` : "Saved. The public site shows the change now.";
      await loadAll(); render();
      const fresh = S.entries.find(x => x.ref === saved.ref || x.id === saved.id);
      if (fresh) openEditor(fresh); else closeEditor();
    } catch (err) {
      console.error(err); status.className = "status-line err"; status.textContent = "Not saved: " + friendly(err);
    } finally { save.disabled = false; }
  });

  const del = can.admin(S.role) && e.inDb ? h("button", { class: "btn quiet", type: "button", onclick: async () => {
    if (!confirm(`Delete “${e.term}” (${e.ref || "no number"}) and its recordings permanently? Exports and backups made before now still hold a copy.`)) return;
    try {
      for (const a of e.audio) await deleteDoc(doc(db, e.coll === "private_entries" ? "private_audio" : "audio", a.clipId)).catch(() => {});
      await deleteDoc(doc(db, e.coll, e.id));
      await audit("delete-word", e.ref || e.id, e.term);
      closeEditor(); await loadAll(); render();
    } catch (err) { status.className = "status-line err"; status.textContent = "Not deleted: " + friendly(err); }
  } }, "Delete word") : null;

  const sheet = h("article", { class: "sheet editor", role: "dialog", "aria-modal": "true", "aria-labelledby": "ed-title" },
    h("div", { class: "sheet-bar" }, h("span", { class: "ref" }, e.ref || (e.isNew ? "New word" : "")), h("button", { class: "icon-btn", type: "button", "aria-label": "Close", svg: ICONS.close, onclick: closeEditor })),
    h("div", { class: "sheet-body" },
      h("h2", { class: "headword", id: "ed-title", lang: "ig" }, e.isNew ? (fromSuggestion ? `Review: ${fromSuggestion.word}` : "Add a word") : e.term),
      fromSuggestion ? h("div", { class: "cite", style: "margin-top:14px" },
        h("p", { class: "cite-text" }, fromSuggestion.kind === "correction" ? "Correction suggested: " : "Suggested by ", fromSuggestion.contributorName || "a visitor", fromSuggestion.village ? `, ${fromSuggestion.village}` : "", "."),
        fromSuggestion.notes ? h("p", { class: "cite-text" }, `“${fromSuggestion.notes}”`) : null) : null,
      !e.inDb && !e.isNew ? h("p", { class: "hint" }, "This is a built-in word. Saving puts it in the database, where it can be recorded and corrected.") : null,
      editable ? h("div", { style: "margin:16px 0" }, charPad({ compact: true })) : null, form,
      h("h3", { class: "subhead" }, "Pronunciation"), soundCheck(), recBox),
    h("div", { class: "editor-foot" }, save, status, h("span", { class: "spacer" }), del));
  layer.replaceChildren(h("div", { class: "sheet-backdrop", onclick: closeEditor }), sheet);
  document.body.style.overflow = "hidden";
}
function closeEditor() { layer.replaceChildren(); document.body.style.overflow = ""; }
document.addEventListener("keydown", ev => { if (ev.key === "Escape" && layer.childElementCount) closeEditor(); });

/* ---------- Add many words at once ---------- */

function openBulk() {
  const cat = h("select", { id: "b-cat", class: "input" }, h("option", { value: "" }, "Choose a category"),
    [...new Set([...CATEGORIES, ...S.entries.map(x => x.category)])].map(c => h("option", {}, c)));
  const newCat = h("input", { class: "input", placeholder: "Or type a new category", maxlength: 60 });
  const pos = h("select", { class: "input", "aria-label": "Part of speech for all rows" }, h("option", { value: "" }, "Part of speech: not set"), PARTS_OF_SPEECH.map(([v, l]) => h("option", { value: v }, l)));
  const village = h("input", { class: "input", placeholder: "Village (optional, for all rows)", maxlength: 100 });
  const source = h("input", { class: "input", placeholder: "Given by (optional, for all rows)", maxlength: 200 });
  const area = (id, label, ph, lang) => h("div", { class: "bulk-col" }, h("label", { for: id }, label),
    h("textarea", { id, class: "bulk-text", wrap: "off", spellcheck: "false", placeholder: ph, lang }));
  const colIg = area("b-ig", "Énuani word", "Otu\nAbuo\nAtọ", "ig");
  const colEn = area("b-en", "English word", "One\nTwo\nThree");
  const colMean = area("b-mean", "Meaning", "\n\n");
  const colNum = area("b-num", "Number", "1\n2\n3");
  const startAt = h("input", { class: "input", type: "number", value: 1, style: "max-width:110px", "aria-label": "Start numbering at" });
  const fill = h("button", { class: "btn quiet", type: "button" }, "Fill 1, 2, 3… to match the Énuani lines");
  const numTools = h("div", { class: "toolbar" }, h("span", {}, "Start at"), startAt, fill);
  const grid = h("div", { class: "bulk-grid three" }, colIg, colEn, colMean, colNum);
  const preview = h("div", { class: "panel tight" });
  const status = h("p", { class: "status-line", role: "status" });
  const publish = h("button", { class: "btn", type: "button", disabled: true }, "Publish");
  const ta = el => el.querySelector("textarea");
  const lines = el => ta(el).value.replace(/\r/g, "").split("\n");
  const category = () => newCat.value.trim() || cat.value;
  const isNumbers = () => category() === "Numbers";

  // Keep the three columns scrolled together so line 12 sits beside line 12.
  const cols = [colIg, colEn, colMean, colNum];
  cols.forEach(c => ta(c).addEventListener("scroll", () => {
    cols.forEach(o => { if (o !== c) ta(o).scrollTop = ta(c).scrollTop; });
  }));
  fill.addEventListener("click", () => {
    const n = lines(colIg).filter((l, i, a) => i < a.length - 1 || l.trim()).length;
    const s0 = Number(startAt.value) || 1;
    ta(colNum).value = Array.from({ length: n }, (_, i) => s0 + i).join("\n");
    draw();
  });

  let rows = [];
  function draw() {
    colNum.hidden = numTools.hidden = !isNumbers();
    colMean.hidden = isNumbers();
    grid.classList.toggle("nums", isNumbers());
    const ig = lines(colIg), en = lines(colEn), num = lines(colNum), mean = lines(colMean);
    const n = Math.max(ig.length, en.length);
    const existing = new Set(S.entries.map(e => plain(e.term) + "|" + plain(e.meaning)));
    rows = [];
    for (let i = 0; i < n; i++) {
      const term = (ig[i] || "").trim().normalize("NFC"), meaning = (en[i] || "").trim(), number = isNumbers() ? (num[i] || "").trim() : "", notes = isNumbers() ? "" : (mean[i] || "").trim();
      if (!term && !meaning) continue;
      let problem = "";
      if (!term) problem = "Énuani missing";
      else if (!meaning) problem = "English missing";
      else if (existing.has(plain(term) + "|" + plain(meaning))) problem = "Already in the dictionary";
      rows.push({ line: i + 1, term, meaning, number, notes, problem });
    }
    const good = rows.filter(r => !r.problem);
    preview.replaceChildren(rows.length ? h("table", { class: "table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Line"), h("th", {}, "Énuani"), h("th", {}, "English"), isNumbers() ? h("th", {}, "Number") : h("th", {}, "Meaning"), h("th", {}, "Check"))),
      h("tbody", {}, rows.map(r => h("tr", {},
        h("td", { class: "muted" }, r.line), h("td", {}, h("span", { class: "term", lang: "ig" }, r.term || "—")), h("td", {}, r.meaning || "—"),
        isNumbers() ? h("td", {}, r.number || "—") : h("td", { class: "muted" }, r.notes || ""),
        h("td", {}, r.problem ? h("span", { class: r.problem.startsWith("Already") ? "tag warn" : "tag red" }, r.problem) : h("span", { class: "tag ok" }, "Ready"))))))
      : h("p", { class: "empty" }, "Rows appear here as you type, matched line by line."));
    const skipped = rows.length - good.length;
    publish.disabled = !good.length || !category();
    publish.textContent = good.length ? `Publish ${good.length} ${good.length === 1 ? "word" : "words"}` : "Publish";
    status.className = "status-line" + (skipped ? " err" : "");
    status.textContent = !category() ? "Choose a category first." : skipped ? `${skipped} ${skipped === 1 ? "row needs" : "rows need"} attention and will be skipped.` : "";
  }
  cols.forEach(c => ta(c).addEventListener("input", draw));
  [cat, newCat].forEach(el => el.addEventListener("input", draw));
  cat.addEventListener("change", draw);

  publish.addEventListener("click", async () => {
    const good = rows.filter(r => !r.problem);
    if (!good.length) return;
    publish.disabled = true; status.className = "status-line"; status.textContent = `Publishing ${good.length} words…`;
    try {
      const refs = await reserveRefs(good.length);
      for (let i = 0; i < good.length; i += 400) {
        const batch = writeBatch(db);
        good.slice(i, i + 400).forEach((r, j) => {
          const ref = refs[i + j];
          batch.set(doc(db, "entries", ref), {
            ref, term: r.term, meaning: r.meaning, category: category(), partOfSpeech: pos.value || (isNumbers() ? "numeral" : ""),
            ...(isNumbers() && r.number ? { number: r.number } : {}),
            ...(r.notes ? { notes: r.notes } : {}),
            village: village.value.trim(), source: source.value.trim(), variants: [], examples: [], audio: [],
            createdAt: serverTimestamp(), createdBy: me(), updatedAt: serverTimestamp(), updatedBy: me()
          });
        });
        await batch.commit();
      }
      await audit("bulk-add", `${refs[0]}–${refs.at(-1)}`, `${good.length} words in ${category()}`);
      await loadAll(); render();
      cols.forEach(c => { ta(c).value = ""; }); draw();
      status.className = "status-line ok"; status.textContent = `Published ${good.length} words (${refs[0]} to ${refs.at(-1)}). They are live on the site now.`;
    } catch (err) {
      console.error(err); publish.disabled = false;
      status.className = "status-line err"; status.textContent = "Not published: " + friendly(err);
    }
  });

  const sheet = h("article", { class: "sheet editor bulk", role: "dialog", "aria-modal": "true", "aria-labelledby": "bulk-title" },
    h("div", { class: "sheet-bar" }, h("span", { class: "ref" }, "Add many words"), h("button", { class: "icon-btn", type: "button", "aria-label": "Close", svg: ICONS.close, onclick: closeEditor })),
    h("div", { class: "sheet-body" },
      h("h2", { class: "headword", id: "bulk-title" }, "Add many words"),
      h("p", { class: "hint" }, "Choose a category. Type the Énuani words in the first column, one per line, then the English words in the same order. The meaning column is optional. Line 1 matches line 1."),
      h("div", { class: "form-grid two", style: "margin-top:16px" }, cat, newCat),
      h("details", { class: "more" }, h("summary", {}, "More options (optional)"), h("div", { class: "form-grid two" }, pos, village, source)),
      h("div", { style: "margin:16px 0" }, charPad({ compact: true })),
      numTools, grid,
      h("h3", { class: "subhead" }, "Check before publishing"), preview),
    h("div", { class: "editor-foot" }, publish, status));
  layer.replaceChildren(h("div", { class: "sheet-backdrop", onclick: closeEditor }), sheet);
  document.body.style.overflow = "hidden";
  draw();
  ta(colIg).focus();
}

// Reserve a run of reference numbers in one step, so a batch gets EZ-0101 to EZ-0120 without gaps or clashes.
async function reserveRefs(count, field = "nextRef", prefix = "EZ") {
  const maxKnown = Math.max(0, ...S.entries.map(e => refNumber(e.ref)));
  const make = first => Array.from({ length: count }, (_, i) => prefix === "EZ" ? formatRef(first + i) : `${prefix}-${String(first + i).padStart(4, "0")}`);
  // If the shared counter cannot be used (for example the new security rules are not published yet),
  // fall back to the next free number after the highest one in use, so adding words never gets stuck.
  if (field === "nextRef") {
    try { return await reserveRefsTx(count, field, maxKnown, make); } catch (err) { console.warn("Counter unavailable, numbering locally", err); return make(maxKnown + 1); }
  }
  try { return await reserveRefsTx(count, field, 0, make); } catch { return make(Date.now() % 100000); }
}
async function reserveRefsTx(count, field, maxKnown, make) {
  return runTransaction(db, async tx => {
    const ref = doc(db, "meta", "counters");
    const snap = await tx.get(ref);
    const first = Math.max(snap.exists() ? snap.data()[field] || 1 : 1, maxKnown + 1);
    tx.set(ref, { [field]: first + count }, { merge: true });
    return make(first);
  });
}

async function nextRef() {
  const [ref] = await reserveRefs(1);
  return ref;
}

async function saveEntry(e, data, targetColl) {
  if (e.isNew) {
    const ref = await nextRef();
    await setDoc(doc(db, targetColl, ref), { ...data, ref, audio: [], createdAt: serverTimestamp(), createdBy: me() });
    await audit("add-word", ref, data.term);
    return { ref, id: ref };
  }
  if (!e.inDb) {
    await setDoc(doc(db, targetColl, e.ref), { ...data, ref: e.ref, audio: [], importedFromSeed: true, createdAt: serverTimestamp(), createdBy: me() });
    await audit("add-word", e.ref, `${data.term} (built-in word saved to database)`);
    return { ref: e.ref, id: e.ref };
  }
  let ref = e.ref;
  if (!ref) { ref = await nextRef(); data.ref = ref; }
  if (targetColl !== e.coll) {
    if (e.audio.length) throw new Error("Move the recordings first: delete them, change who can see the word, then record again.");
    const old = (await getDoc(doc(db, e.coll, e.id))).data();
    await setDoc(doc(db, targetColl, e.id), { ...old, ...data });
    await deleteDoc(doc(db, e.coll, e.id));
    await audit("change-visibility", ref, targetColl === "private_entries" ? "community only" : "public");
  } else {
    await updateDoc(doc(db, e.coll, e.id), data);
    await audit("edit-word", ref, data.term);
  }
  return { ref, id: e.id };
}

/* ---------- Recorder ---------- */

function recorderUi(e, redraw, status) {
  const audioColl = e.coll === "private_entries" ? "private_audio" : "audio";
  const clips = e.audio.map((a, i) => h("div", { class: "clip" },
    clipPlayer(a, audioColl),
    h("span", {}, a.speaker ? `${a.speaker}${a.village ? ", " + a.village : ""}` : `Recording ${i + 1}`, h("span", { class: "muted" }, ` ${a.durationSec || "?"} s`)),
    h("span", { class: "spacer" }),
    can.edit(S.role) ? h("button", { class: "btn quiet", type: "button", onclick: async () => {
      if (!confirm("Delete this recording permanently?")) return;
      try {
        await deleteDoc(doc(db, audioColl, a.clipId));
        const rest = e.audio.filter(x => x.clipId !== a.clipId);
        await updateDoc(doc(db, e.coll, e.id), { audio: rest, updatedAt: serverTimestamp(), updatedBy: me() });
        e.audio = rest; await audit("delete-recording", e.ref, a.clipId); redraw();
      } catch (err) { status.className = "status-line err"; status.textContent = "Not deleted: " + friendly(err); }
    } }, "Delete") : null));

  if (!can.record(S.role)) return h("div", {}, clips.length ? clips : h("p", { class: "hint" }, "No recordings yet."));
  const who = speakerBar();
  const timer = h("span", { class: "timer" }, "0.0 s");
  const meter = h("span", { class: "meter" }, h("span"));
  const recBtn = h("button", { class: "rec-btn", type: "button", "aria-label": "Start recording", svg: ICONS.mic });
  const preview = h("div", { class: "rec-row" });
  const file = h("input", { type: "file", accept: "audio/*", class: "visually-hidden", id: "f-audio-file" });
  let session = null, take = null;

  recBtn.addEventListener("click", async () => {
    if (session) { finish(); return; }
    try {
      session = await startRecording({
        onTick: s => { timer.textContent = `${s.toFixed(1)} s`; },
        onLevel: p => { meter.firstChild.style.width = Math.min(100, p * 140) + "%"; }
      });
      session.autoStop.then(finish);
      recBtn.classList.add("is-recording"); recBtn.innerHTML = ICONS.stop; recBtn.setAttribute("aria-label", "Stop recording");
      preview.replaceChildren(h("span", { class: "hint" }, `Say the word clearly. Recording stops by itself after ${MAX_SECONDS} seconds.`));
    } catch (err) {
      console.warn(err); status.className = "status-line err"; status.textContent = micProblem(err);
    }
  });
  async function finish() {
    if (!session) return;
    const s = session; session = null;
    take = await s.stop();
    recBtn.classList.remove("is-recording"); recBtn.innerHTML = ICONS.mic; recBtn.setAttribute("aria-label", "Record again");
    meter.firstChild.style.width = "0";
    showTake();
  }
  file.addEventListener("change", () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 650000) { status.className = "status-line err"; status.textContent = "That file is too large. Use a clip under 650 KB, about 12 seconds of WAV."; return; }
    take = { blob: f, durationSec: 0, sampleRate: 0 };
    const probe = new Audio(URL.createObjectURL(f));
    probe.addEventListener("loadedmetadata", () => { take.durationSec = Math.round(probe.duration * 10) / 10; });
    showTake();
  });
  function showTake() {
    const url = URL.createObjectURL(take.blob);
    const saveBtn = h("button", { class: "btn", type: "button" }, e.inDb ? "Save recording" : "Keep this recording");
    if (isSilent(take)) { status.className = "status-line err"; status.textContent = SILENT_HINT; }
    else if (take.peak != null) { status.className = "status-line"; status.textContent = levelLabel(take); }
    saveBtn.addEventListener("click", async () => {
      const w = who.get();
      if (!w.ok) { status.className = "status-line err"; status.textContent = "Tick \"I am recording my own voice\", or add the speaker's name and tick their consent box."; return; }
      if (!e.inDb) {
        // A new word: keep the recording and save it together with the word.
        e.pendingTake = take; e.pendingWho = w;
        preview.replaceChildren(h("audio", { controls: true, src: url }), h("span", { class: "tag ok" }, "Kept. It is saved when you publish the word."));
        return;
      }
      saveBtn.disabled = true; status.className = "status-line"; status.textContent = "Saving the recording…";
      try {
        const data = await blobToBase64(take.blob);
        if (data.length > 900000) throw new Error("The recording is too long. Keep it under 12 seconds.");
        const meta = { speaker: w.speaker, village: w.village, durationSec: take.durationSec, sampleRate: take.sampleRate, recordedAt: new Date().toISOString() };
        const clip = await addDoc(collection(db, audioColl), { ref: e.ref, data, mime: take.blob.type || "audio/wav", consent: true, recordedBy: me(), ...meta });
        const item = { clipId: clip.id, ...meta };
        await updateDoc(doc(db, e.coll, e.id), { audio: arrayUnion(item), updatedAt: serverTimestamp(), updatedBy: me() });
        e.audio = [...e.audio, item]; take = null;
        await audit("add-recording", e.ref, meta.speaker);
        status.className = "status-line ok"; status.textContent = "Recording saved and live on the public site.";
        redraw();
      } catch (err) { saveBtn.disabled = false; status.className = "status-line err"; status.textContent = "Not saved: " + friendly(err); }
    });
    preview.replaceChildren(h("audio", { controls: true, src: url }), saveBtn, h("button", { class: "btn quiet", type: "button", onclick: () => { take = null; preview.replaceChildren(); } }, "Discard"));
  }

  return h("div", { class: "recorder" },
    clips.length ? h("div", {}, clips) : null,
    h("div", { class: "rec-row" }, recBtn, meter, timer, h("label", { class: "btn quiet", for: "f-audio-file" }, "Upload a file"), file),
    preview,
    who.el);
}

function clipPlayer(a, coll) {
  const b = h("button", { class: "play", type: "button", "aria-label": "Play recording", svg: ICONS.play });
  const player = new Audio();
  player.addEventListener("ended", () => { b.innerHTML = ICONS.play; });
  b.addEventListener("click", async () => {
    if (!player.paused) { player.pause(); b.innerHTML = ICONS.play; return; }
    try { player.src = player.src || await audioUrl(a.clipId, coll); await player.play(); b.innerHTML = ICONS.pause; }
    catch { b.innerHTML = ICONS.play; }
  });
  return b;
}

/* ---------- Shared recording widget ---------- */

// Speaker details are remembered on this device so a recording session needs them only once.
const speakerPrefs = () => { try { return JSON.parse(localStorage.getItem("ezd-speaker") || "{}"); } catch { return {}; } };
const saveSpeakerPrefs = p => { try { localStorage.setItem("ezd-speaker", JSON.stringify(p)); } catch { /* ignore */ } };
const consentGiven = new Set(); // speakers who agreed during this session

function speakerBar(onChange) {
  const p = speakerPrefs();
  const selfName = S.role === "owner" ? SITE.compiler : (S.user?.displayName || (S.user?.email || "").split("@")[0]);
  const selfBox = h("input", { type: "checkbox", checked: p.self !== false });
  const self = h("label", { class: "check self-voice" }, selfBox, h("span", {}, h("b", {}, "I am recording my own voice"), ` (credited to ${selfName})`));
  const others = h("div");
  const speaker = h("input", { class: "input", placeholder: "Speaker's name", "aria-label": "Speaker's name", maxlength: 100, value: p.speaker || "" });
  const village = h("input", { class: "input", placeholder: "Speaker's village", "aria-label": "Speaker's village", maxlength: 100, value: p.village || "" });
  const box = h("input", { type: "checkbox" });
  const consent = h("label", { class: "check" }, box, h("span", {}, "I asked the speaker, and they agree that their recordings may be kept in the archive and shared under CC BY-NC 4.0 (free non-commercial use), with their name as credit."));
  const sync = () => {
    saveSpeakerPrefs({ ...speakerPrefs(), speaker: speaker.value.trim(), village: village.value.trim() });
    box.checked = consentGiven.has(speaker.value.trim().toLowerCase());
    onChange?.();
  };
  box.addEventListener("change", () => {
    const k = speaker.value.trim().toLowerCase();
    if (box.checked && k) consentGiven.add(k); else consentGiven.delete(k);
    onChange?.();
  });
  speaker.addEventListener("input", sync); village.addEventListener("input", sync);
  box.checked = consentGiven.has((p.speaker || "").toLowerCase());
  const showOthers = () => { others.hidden = selfBox.checked; };
  selfBox.addEventListener("change", () => { saveSpeakerPrefs({ ...speakerPrefs(), self: selfBox.checked }); showOthers(); onChange?.(); });
  others.append(h("div", { class: "form-grid two" }, speaker, village), consent);
  showOthers();
  const get = () => selfBox.checked
    ? { speaker: selfName, village: "", ok: true }
    : { speaker: speaker.value.trim(), village: village.value.trim(), ok: box.checked && !!speaker.value.trim() };
  return { el: h("div", { class: "panel card speaker-bar" }, h("h3", {}, "Who is speaking?"), self, others), get };
}

// A record button with timer and level meter. Calls onTake({blob, durationSec, sampleRate}) when a take is ready.
function recControl({ onTake, onError, hint = `Speak clearly. Recording stops by itself after ${MAX_SECONDS} seconds.`, big = false }) {
  const timer = h("span", { class: "timer" }, "0.0 s");
  const meter = h("span", { class: "meter" }, h("span"));
  const btn = h("button", { class: "rec-btn" + (big ? " big" : ""), type: "button", "aria-label": "Start recording", svg: ICONS.mic });
  const note = h("span", { class: "hint" }, "Tap the red button to record.");
  let session = null;
  async function start() {
    try {
      session = await startRecording({
        onTick: s => { timer.textContent = `${s.toFixed(1)} s`; },
        onLevel: p => { meter.firstChild.style.width = Math.min(100, p * 140) + "%"; }
      });
      session.autoStop.then(stop);
      btn.classList.add("is-recording"); btn.innerHTML = ICONS.stop; btn.setAttribute("aria-label", "Stop recording");
      note.textContent = hint;
    } catch (err) { console.warn(err); onError?.(micProblem(err)); }
  }
  async function stop() {
    if (!session) return;
    const s = session; session = null;
    const take = await s.stop();
    btn.classList.remove("is-recording"); btn.innerHTML = ICONS.mic; btn.setAttribute("aria-label", "Record again");
    meter.firstChild.style.width = "0"; note.textContent = isSilent(take) ? SILENT_HINT : `Listen back, then save, or tap red to record again. ${levelLabel(take)}`;
    onTake(take);
  }
  btn.addEventListener("click", () => session ? stop() : start());
  return { el: h("div", { class: "rec-row" }, btn, meter, timer, note), toggle: () => (session ? stop() : start()), recording: () => !!session };
}

async function storeClip(take, meta, coll) {
  const data = await blobToBase64(take.blob);
  if (data.length > 900000) throw new Error(`The recording is too long. Keep it under ${MAX_SECONDS} seconds.`);
  const clip = await addDoc(collection(db, coll), { data, mime: take.blob.type || "audio/wav", consent: true, recordedBy: me(), ...meta });
  return clip.id;
}

/* ---------- Recording studio: one word after another ---------- */

const studio = { filter: "missing", cat: "", pos: 0 };

// A quick check that separates the two halves of the problem: can this phone play sound, and does the microphone hear you?
function soundCheck() {
  const out = h("p", { class: "status-line", role: "status" });
  const tone = () => {
    const rate = 24000, pcm = new Float32Array(rate);
    for (let i = 0; i < pcm.length; i++) pcm[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate) * Math.min(1, i / 2000, (pcm.length - i) / 2000);
    return URL.createObjectURL(encodeWav(pcm, rate));
  };
  const player = h("audio", { controls: true, src: tone(), style: "max-width:100%" });
  const meter = h("span", { class: "meter", style: "max-width:260px" }, h("span"));
  let session = null;
  const micBtn = h("button", { class: "btn secondary", type: "button" }, "Test the microphone");
  micBtn.addEventListener("click", async () => {
    if (session) { await session.stop().catch(() => {}); session = null; micBtn.textContent = "Test the microphone"; meter.firstChild.style.width = "0"; return; }
    let best = 0;
    try {
      session = await startRecording({ onLevel: p => { best = Math.max(best, p); meter.firstChild.style.width = Math.min(100, p * 140) + "%"; out.textContent = `Speak now. Loudest so far: ${Math.round(best * 100)}%.`; } });
      micBtn.textContent = "Stop the test";
      out.className = "status-line"; out.textContent = "Speak now and watch the bar.";
      setTimeout(async () => {
        if (!session) return;
        const s = session; session = null; micBtn.textContent = "Test the microphone";
        const take = await s.stop().catch(() => null);
        meter.firstChild.style.width = "0";
        out.className = "status-line " + (best > 0.02 ? "ok" : "err");
        out.textContent = best > 0.02
          ? `The microphone hears you (loudest ${Math.round(best * 100)}%). ${take ? levelLabel(take) : ""}`
          : "The bar did not move, so the microphone is not hearing you. Check Chrome's microphone permission, unplug earphones or Bluetooth, and close other apps using the microphone.";
      }, 5000);
    } catch (err) { out.className = "status-line err"; out.textContent = micProblem(err); }
  });
  return h("details", { class: "more", style: "margin-bottom:16px" }, h("summary", {}, "Sound check: no sound when playing back?"),
    h("div", { style: "display:grid;gap:12px" },
      h("p", { class: "hint" }, "1. Play this test tone. If you hear a beep, your phone can play recordings. If not, turn up the media volume while it plays, and check silent mode and Bluetooth."),
      player,
      h("p", { class: "hint" }, "2. Tap Test the microphone and speak for 5 seconds. The bar should jump when you talk."),
      h("div", { class: "rec-row" }, micBtn, meter), out));
}

function viewStudio() {
  const status = h("p", { class: "status-line", role: "status" });
  const who = speakerBar(() => draw());
  const filter = h("select", { class: "input", "aria-label": "Which words" },
    [["missing", "Words without sound"], ["all", "All words"]].map(([v, l]) => h("option", { value: v, selected: studio.filter === v }, l)));
  const cats = [...new Set(S.entries.map(e => e.category))].sort();
  const cat = h("select", { class: "input", "aria-label": "Category" }, h("option", { value: "" }, "All categories"), cats.map(c => h("option", { selected: studio.cat === c }, c)));
  filter.addEventListener("change", () => { studio.filter = filter.value; studio.pos = 0; draw(); });
  cat.addEventListener("change", () => { studio.cat = cat.value; studio.pos = 0; draw(); });
  const stage = h("div");
  const notImported = S.entries.filter(e => !e.inDb).length;

  function list() {
    return S.entries.filter(e => e.inDb && (!studio.cat || e.category === studio.cat) && (studio.filter === "all" || !e.audio.length)).sort(compareEntries);
  }
  function draw() {
    const words = list();
    const done = S.entries.filter(e => e.audio.length).length;
    if (!words.length) {
      stage.replaceChildren(h("div", { class: "panel empty" }, h("strong", {}, studio.filter === "missing" ? "Every word here has a recording" : "No words to record"),
        h("p", {}, notImported ? `${notImported} built-in words must be imported first: open Data and backup, then Import.` : "Choose another category, or show all words.")));
      return;
    }
    if (studio.pos >= words.length) studio.pos = 0;
    const e = words[studio.pos];
    let take = null;
    const preview = h("div", { class: "rec-row" });
    const save = h("button", { class: "btn", type: "button", disabled: true }, "Save and next word");
    const rec = recControl({
      big: true,
      onTake: t => { take = t; preview.replaceChildren(h("audio", { controls: true, autoplay: true, src: URL.createObjectURL(t.blob) })); save.disabled = false; save.focus(); },
      onError: m => { status.className = "status-line err"; status.textContent = m; }
    });
    save.addEventListener("click", async () => {
      const w = who.get();
      if (!w.ok) { status.className = "status-line err"; status.textContent = "Tick \"I am recording my own voice\", or add the speaker's name and tick their consent box."; return; }
      save.disabled = true; status.className = "status-line"; status.textContent = "Saving…";
      try {
        const coll = e.coll === "private_entries" ? "private_audio" : "audio";
        const meta = { speaker: w.speaker, village: w.village, durationSec: take.durationSec, sampleRate: take.sampleRate, recordedAt: new Date().toISOString() };
        const clipId = await storeClip(take, { ref: e.ref, ...meta }, coll);
        const item = { clipId, ...meta };
        await updateDoc(doc(db, e.coll, e.id), { audio: arrayUnion(item), updatedAt: serverTimestamp(), updatedBy: me() });
        e.audio = [...e.audio, item];
        await audit("add-recording", e.ref, w.speaker);
        status.className = "status-line ok"; status.textContent = `Saved ${e.term}. It is live on the site.`;
        if (studio.filter === "all") studio.pos += 1;
        draw();
      } catch (err) { save.disabled = false; status.className = "status-line err"; status.textContent = "Not saved: " + friendly(err); }
    });
    stage.replaceChildren(h("section", { class: "panel studio" },
      h("p", { class: "studio-progress" }, `Word ${studio.pos + 1} of ${words.length}`, h("span", {}, `${done} of ${S.entries.length} words have sound`)),
      h("div", { class: "studio-word", lang: "ig" }, e.term),
      h("p", { class: "studio-meaning" }, e.meaning, h("span", { class: "muted" }, ` (${e.category}, ${e.ref})`)),
      e.audio.length ? h("p", { class: "hint" }, `Already has ${e.audio.length} recording${e.audio.length > 1 ? "s" : ""}. A new one is added beside it.`) : null,
      rec.el, preview,
      h("div", { class: "sheet-actions" }, save,
        h("button", { class: "btn quiet", type: "button", onclick: () => { studio.pos = Math.max(0, studio.pos - 1); draw(); } }, "Previous"),
        h("button", { class: "btn quiet", type: "button", onclick: () => { studio.pos += 1; draw(); } }, "Skip this word")),
      h("p", { class: "hint" }, "On a computer: press the space bar to start and stop, and Enter to save.")));
    stage.onkeydown = null;
    window.__studioKeys = ev => {
      if (S.tab !== "record" || layer.childElementCount || /input|textarea|select/i.test(document.activeElement.tagName)) return;
      if (ev.code === "Space") { ev.preventDefault(); rec.toggle(); }
      if (ev.key === "Enter" && !save.disabled) { ev.preventDefault(); save.click(); }
    };
  }
  draw();
  return h("div", {},
    h("p", { class: "summary" }, "Record words one after another. Fill in the speaker once, then record, listen, and save. The next word appears by itself."),
    soundCheck(), who.el, h("div", { class: "toolbar", style: "margin-top:16px" }, filter, cat), status, stage);
}
document.addEventListener("keydown", ev => window.__studioKeys?.(ev));

/* ---------- Stories: each line is its own short recording ---------- */

function viewStories() {
  const box = h("div", {}, h("p", { class: "status-line" }, "Loading stories…"));
  getDocs(collection(db, "stories")).then(snap => {
    const stories = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.ref).localeCompare(String(b.ref)));
    box.replaceChildren(
      h("div", { class: "toolbar" }, h("p", { class: "summary", style: "margin:0" }, "Stories, proverbs, songs and conversations. Each line has its own recording of up to 12 seconds, so listeners see every line as it is spoken."),
        h("span", { class: "spacer" }), can.edit(S.role) ? h("button", { class: "btn", type: "button", onclick: () => openStory(null) }, h("span", { svg: ICONS.plus }), "New story") : null),
      stories.length ? h("div", { class: "panel tight" }, h("table", { class: "table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Title"), h("th", { class: "hide-sm" }, "Lines"), h("th", {}, "Recorded"), h("th", {}, "Status"))),
        h("tbody", {}, stories.map(st => {
          const lines = st.lines || [], rec = lines.filter(l => l.clipId).length;
          return h("tr", { class: "clickable", tabindex: 0, onclick: () => openStory(st), onkeydown: ev => ev.key === "Enter" && openStory(st) },
            h("td", {}, h("b", {}, st.title), h("div", { class: "muted" }, st.ref || "")),
            h("td", { class: "hide-sm" }, lines.length),
            h("td", {}, h("span", { class: rec === lines.length && rec ? "tag ok" : "tag warn" }, `${rec} of ${lines.length}`)),
            h("td", {}, h("span", { class: st.published ? "tag ok" : "tag" }, st.published ? "Published" : "Draft")));
        }))))
        : h("div", { class: "panel empty" }, h("strong", {}, "No stories yet"), h("p", {}, "Choose New story to write the first one.")));
  }).catch(err => box.replaceChildren(h("p", { class: "status-line err" }, "Stories could not be loaded: " + friendly(err))));
  return box;
}

function openStory(story) {
  const st = story ? JSON.parse(JSON.stringify(story)) : { title: "", summary: "", lines: [], published: false };
  const status = h("p", { class: "status-line", role: "status" });
  const title = h("input", { class: "input", id: "s-title", maxlength: 150, value: st.title, placeholder: "Title, for example: The tortoise and the birds" });
  const summary = h("textarea", { class: "input", id: "s-summary", maxlength: 600, rows: 2, placeholder: "One or two sentences on what the story is about" });
  summary.value = st.summary || "";
  const kind = h("select", { class: "input", id: "s-kind" }, ["Story", "Proverb", "Song", "Conversation", "History", "Other"].map(k => h("option", { selected: st.kind === k }, k)));
  const who = speakerBar();
  const linesBox = h("div");

  // Text entry: Énuani lines on the left, English on the right, matched line by line.
  const ig = h("textarea", { class: "bulk-text", wrap: "off", lang: "ig", spellcheck: "false", placeholder: "First line in Énuani\nSecond line\n…" });
  const en = h("textarea", { class: "bulk-text", wrap: "off", spellcheck: "false", placeholder: "First line in English\nSecond line\n…" });
  ig.value = st.lines.map(l => l.text).join("\n"); en.value = st.lines.map(l => l.translation).join("\n");
  [ig, en].forEach(t => t.addEventListener("scroll", () => { (t === ig ? en : ig).scrollTop = t.scrollTop; }));
  const apply = h("button", { class: "btn secondary", type: "button" }, "Update the lines");
  apply.addEventListener("click", () => {
    const a = ig.value.replace(/\r/g, "").split("\n"), b = en.value.replace(/\r/g, "").split("\n");
    const n = Math.max(a.length, b.length), next = [];
    for (let i = 0; i < n; i++) {
      const text = (a[i] || "").trim().normalize("NFC"), translation = (b[i] || "").trim();
      if (!text && !translation) continue;
      const old = st.lines.find(l => l.text === text); // keep a recording when its line is unchanged
      next.push({ text, translation, ...(old?.clipId ? { clipId: old.clipId, durationSec: old.durationSec, speaker: old.speaker } : {}) });
    }
    st.lines = next; drawLines();
    status.className = "status-line"; status.textContent = `${next.length} lines. Record each one below, then save.`;
  });

  function drawLines() {
    linesBox.replaceChildren(...st.lines.map((l, i) => {
      const row = h("div", { class: "story-line-edit" });
      const paint = () => {
        const rec = recControl({
          hint: "Read this line. Stops by itself after 12 seconds.",
          onTake: t => { l.pending = t; paint(); },
          onError: m => { status.className = "status-line err"; status.textContent = m; }
        });
        row.replaceChildren(
          h("div", { class: "sl-num" }, i + 1),
          h("div", { class: "sl-text" }, h("div", { class: "sl-ig", lang: "ig" }, l.text || h("span", { class: "tag red" }, "Énuani missing")), h("div", { class: "sl-en" }, l.translation || h("span", { class: "tag warn" }, "English missing"))),
          h("div", { class: "sl-audio" },
            l.clipId && !l.pending ? h("div", { class: "rec-row" }, clipPlayer({ clipId: l.clipId }, "audio"), h("span", { class: "tag ok" }, `Recorded ${l.durationSec || ""} s`)) : null,
            l.pending ? h("div", { class: "rec-row" }, h("audio", { controls: true, src: URL.createObjectURL(l.pending.blob) }), h("span", { class: "tag warn" }, "Not saved yet")) : null,
            rec.el));
      };
      paint();
      return row;
    }));
  }
  drawLines();

  const save = h("button", { class: "btn", type: "button" }, "Save story");
  const pub = h("label", { class: "check" }, h("input", { type: "checkbox", checked: st.published }), h("span", {}, "Published: visible on the public site"));
  save.addEventListener("click", async () => {
    if (!title.value.trim()) { status.className = "status-line err"; status.textContent = "Give the story a title."; return; }
    if (!st.lines.length) { status.className = "status-line err"; status.textContent = "Add the lines, then choose Update the lines."; return; }
    const pending = st.lines.filter(l => l.pending);
    const w = who.get();
    if (pending.length && !w.ok) { status.className = "status-line err"; status.textContent = "Tick \"I am recording my own voice\", or add the speaker's name and tick their consent box."; return; }
    save.disabled = true; status.className = "status-line"; status.textContent = "Saving…";
    try {
      if (!st.id) {
        const [ref] = await reserveRefs(1, "nextStoryRef", "ST");
        st.ref = ref; st.id = ref;
      }
      let n = 0;
      for (const [i, l] of st.lines.entries()) {
        if (!l.pending) continue;
        status.textContent = `Saving recording ${++n} of ${pending.length}…`;
        const meta = { speaker: w.speaker, village: w.village, durationSec: l.pending.durationSec, sampleRate: l.pending.sampleRate, recordedAt: new Date().toISOString() };
        l.clipId = await storeClip(l.pending, { story: st.ref, line: i, ...meta }, "audio");
        l.durationSec = meta.durationSec; l.speaker = w.speaker;
        delete l.pending;
      }
      const lines = st.lines.map(({ pending, ...rest }) => rest);
      await setDoc(doc(db, "stories", st.id), {
        ref: st.ref, title: title.value.trim(), summary: summary.value.trim(), kind: kind.value,
        speaker: w.speaker || st.speaker || "", village: w.village || st.village || "",
        lines, published: pub.querySelector("input").checked,
        updatedAt: serverTimestamp(), updatedBy: me(), ...(story ? {} : { createdAt: serverTimestamp(), createdBy: me() })
      }, { merge: true });
      await audit(story ? "edit-story" : "add-story", st.ref, title.value.trim());
      status.className = "status-line ok"; status.textContent = pub.querySelector("input").checked ? `Saved and published as ${st.ref}.` : `Saved as a draft (${st.ref}).`;
      drawLines(); story = st;
    } catch (err) { console.error(err); status.className = "status-line err"; status.textContent = "Not saved: " + friendly(err); }
    finally { save.disabled = false; }
  });

  const sheet = h("article", { class: "sheet editor bulk", role: "dialog", "aria-modal": "true", "aria-labelledby": "story-title" },
    h("div", { class: "sheet-bar" }, h("span", { class: "ref" }, st.ref || "New story"), h("button", { class: "icon-btn", type: "button", "aria-label": "Close", svg: ICONS.close, onclick: () => { closeEditor(); if (S.tab === "stories") render(); } })),
    h("div", { class: "sheet-body" },
      h("h2", { class: "headword", id: "story-title" }, story ? st.title : "New story"),
      h("div", { class: "form-grid two", style: "margin-top:12px" },
        h("div", { class: "field span-2" }, h("label", { for: "s-title" }, "Title"), title),
        h("div", { class: "field span-2" }, h("label", { for: "s-summary" }, "What it is about"), summary),
        h("div", { class: "field" }, h("label", { for: "s-kind" }, "Kind"), kind)),
      h("h3", { class: "subhead" }, "1. Write the lines"),
      h("p", { class: "hint" }, "One sentence per line. Énuani on the left, English on the right, in the same order. Keep each line short enough to say in 12 seconds."),
      h("div", { style: "margin:10px 0" }, charPad({ compact: true })),
      h("div", { class: "bulk-grid" }, h("div", { class: "bulk-col" }, h("label", {}, "Énuani"), ig), h("div", { class: "bulk-col" }, h("label", {}, "English"), en)),
      h("div", { class: "sheet-actions" }, apply),
      h("h3", { class: "subhead" }, "2. Record each line"), who.el, linesBox),
    h("div", { class: "editor-foot" }, save, pub, status));
  layer.replaceChildren(h("div", { class: "sheet-backdrop" }), sheet);
  document.body.style.overflow = "hidden";
}

/* ---------- Suggestions ---------- */

function viewSuggestions() {
  if (!S.suggestions.length) return h("div", { class: "panel empty" }, h("strong", {}, "No suggestions waiting"), h("p", {}, "New words sent from the public site appear here for review."));
  return h("div", { class: "panel tight" }, h("table", { class: "table" },
    h("thead", {}, h("tr", {}, h("th", {}, "Word"), h("th", {}, "Meaning"), h("th", { class: "hide-sm" }, "From"), h("th", {}, ""))),
    h("tbody", {}, S.suggestions.map(sg => h("tr", {},
      h("td", {}, h("span", { class: "term", lang: "ig" }, sg.word), " ", sg.kind === "correction" ? h("span", { class: "tag warn" }, `Correction to ${sg.entryRef}`) : null,
        sg.notes ? h("div", { class: "muted" }, sg.notes) : null),
      h("td", {}, sg.meaning, h("div", { class: "muted" }, sg.category)),
      h("td", { class: "hide-sm muted" }, [sg.contributorName, sg.village].filter(Boolean).join(", ") || "Anonymous",
        sg.createdAt?.seconds ? h("div", {}, new Date(sg.createdAt.seconds * 1000).toLocaleDateString("en-GB")) : null),
      h("td", {}, h("div", { class: "sheet-actions", style: "margin:0;flex-wrap:nowrap" },
        can.edit(S.role) ? h("button", { class: "btn secondary", type: "button", onclick: () => {
          const target = sg.kind === "correction" ? S.entries.find(x => x.ref === sg.entryRef) : null;
          openEditor(target || null, sg);
        } }, "Review") : null,
        h("button", { class: "btn quiet", type: "button", onclick: async () => {
          if (!confirm(`Reject “${sg.word}”? It will not be published.`)) return;
          try { await updateDoc(doc(db, "suggestions", sg.id), { status: "rejected", reviewedAt: serverTimestamp(), reviewedBy: me() }); await audit("reject-suggestion", sg.id, sg.word); await loadAll(); render(); }
          catch (err) { alert("Not rejected: " + friendly(err)); }
        } }, "Reject"))))))));
}

/* ---------- Future features (switchboard) ---------- */

function viewFeatures() {
  const m = metrics(S.entries, S.team);
  const groups = ["Now", "1–5 years", "5–10 years", "10–20 years", "20–50 years", "50–100 years"];
  const intro = {
    "Now": "The foundation. Always on.",
    "1–5 years": "Built and ready. Switch on when the community and the data are ready.",
    "5–10 years": "Some built, some planned. Planned features show what data to collect now.",
    "10–20 years": "Planned. The dictionary is collecting the data these will need.",
    "20–50 years": "Planned, for handing the archive to future custodians.",
    "50–100 years": "Planned, to keep the archive readable for a century."
  };
  return h("div", { class: "features" },
    h("p", { class: "summary" }, "Preview shows a feature only to the team, on the public site, so you can check it. On shows it to everyone. Off hides it again and never deletes data."),
    groups.map(g => h("section", { class: "horizon" },
      h("h2", {}, g === "Now" ? "Now" : `In ${g}`), h("p", {}, intro[g]),
      h("div", { class: "panel tight" }, FEATURES.filter(f => f.horizon === g).map(f => featureRow(f, m))))));
}

function featureRow(f, m) {
  const flag = S.flags[f.id] || {};
  const status = f.core ? "on" : flag.status || "off";
  let control;
  if (f.core) control = h("span", { class: "tag ok" }, "Always on");
  else if (!f.built) control = h("span", { class: "tag" }, h("span", { svg: ICONS.lock, style: "display:inline-block;vertical-align:-4px;margin-right:4px" }), "Plan only");
  else {
    control = h("div", { class: "segmented", role: "group", "aria-label": `${f.name} status` }, [["off", "Off"], ["preview", "Preview"], ["on", "On"]].map(([val, l]) =>
      h("button", { type: "button", "data-v": val, "aria-pressed": String(status === val), disabled: !can.admin(S.role), onclick: () => setFlag(f, val, m) }, l)));
  }
  let ready = null;
  if (f.unlock) {
    if (f.unlock.metric === "manual") ready = h("div", { class: "ready" }, `Unlock when: ${f.unlock.label}.`);
    else {
      const have = m[f.unlock.metric] ?? 0, pct = Math.min(100, Math.round(have / f.unlock.target * 100));
      ready = h("div", { class: "ready" }, h("span", { class: "meter" }, h("span", { style: `width:${pct}%` })), `${have} of ${f.unlock.target} ${f.unlock.label}`);
    }
  }
  const pendingNote = flag.requestedStatus && flag.requestedBy ? h("div", { class: "ready" }, h("span", { class: "tag warn" }, `${flag.requestedBy} asked to set this to ${flag.requestedStatus}. A second administrator must confirm.`)) : null;
  return h("div", { class: "feature" },
    h("div", {}, h("h3", {}, f.name, f.twoPerson ? h("span", { class: "tag warn" }, "Needs two administrators") : null, !f.core && f.built ? h("span", { class: "tag" }, "Built") : null),
      h("p", {}, f.about)),
    control, ready, pendingNote);
}

async function setFlag(f, val, m) {
  const flag = S.flags[f.id] || {};
  if ((flag.status || "off") === val) return;
  if (val !== "off" && f.unlock && f.unlock.metric !== "manual" && (m[f.unlock.metric] ?? 0) < f.unlock.target) {
    if (!confirm(`${f.name} is not at its target yet (${m[f.unlock.metric] ?? 0} of ${f.unlock.target} ${f.unlock.label}). Turn it to ${val} anyway?`)) return;
  }
  let next = { status: val, changedBy: me(), changedAt: new Date().toISOString() };
  if (f.twoPerson && val !== "off") {
    if (!flag.requestedBy || flag.requestedBy === me() || flag.requestedStatus !== val) {
      next = { ...flag, requestedStatus: val, requestedBy: me(), requestedAt: new Date().toISOString() };
      alert("Request recorded. A second administrator must choose the same setting to confirm.");
    }
  }
  try {
    await setDoc(doc(db, "settings", "features"), { flags: { [f.id]: next } }, { merge: true });
    S.flags[f.id] = next;
    await audit("feature-switch", f.id, next.status ? `${flag.status || "off"} → ${next.status}` : `requested ${val}`);
    render();
  } catch (err) { alert("Not changed: " + friendly(err)); }
}

/* ---------- Data and backup ---------- */

function viewData() {
  const notImported = S.entries.filter(e => !e.inDb).length;
  const noRef = S.entries.filter(e => e.inDb && !e.ref).length;
  const status = h("p", { class: "status-line", role: "status" });
  const run = (fn, label) => async ev => {
    const b = ev.currentTarget; b.disabled = true; status.className = "status-line"; status.textContent = label + "…";
    try { const msg = await fn(); status.className = "status-line ok"; status.textContent = msg; }
    catch (err) { console.error(err); status.className = "status-line err"; status.textContent = "Stopped: " + friendly(err); }
    finally { b.disabled = false; }
  };
  return h("div", {},
    status,
    h("div", { class: "data-grid" },
      h("section", { class: "panel card" }, h("h3", {}, "Move built-in words into the database"),
        h("p", {}, notImported ? `${notImported} words still live only in the app's code. Import them so they can be recorded, corrected and backed up like every other word. Words already in the database are not touched.` : "Done. Every built-in word is in the database."),
        h("div", { class: "sheet-actions" }, h("button", { class: "btn", type: "button", disabled: !notImported, onclick: run(importSeed, "Importing") }, `Import ${notImported} words`))),
      h("section", { class: "panel card" }, h("h3", {}, "Give every word a reference number"),
        h("p", {}, noRef ? `${noRef} words added before this update have no reference number. Each gets the next free number, such as ${formatRef(Math.max(0, ...S.entries.map(e => refNumber(e.ref))) + 1)}.` : "Done. Every word has a permanent reference number."),
        h("div", { class: "sheet-actions" }, h("button", { class: "btn", type: "button", disabled: !noRef, onclick: run(assignRefs, "Numbering") }, "Assign numbers"))),
      h("section", { class: "panel card" }, h("h3", {}, "Export the dictionary"),
        h("p", {}, "Open formats that any future software can read. Keep copies in at least three places: this computer, a cloud drive, and a memory stick or archive."),
        h("div", { class: "sheet-actions" },
          h("button", { class: "btn secondary", type: "button", onclick: run(() => exportJson(false), "Preparing") }, h("span", { svg: ICONS.download }), "Words (JSON)"),
          h("button", { class: "btn secondary", type: "button", onclick: run(exportCsv, "Preparing") }, h("span", { svg: ICONS.download }), "Words (CSV)"),
          h("button", { class: "btn secondary", type: "button", onclick: run(exportLift, "Preparing") }, h("span", { svg: ICONS.download }), "Dictionary standard (LIFT)"))),
      h("section", { class: "panel card" }, h("h3", {}, "Full backup"),
        h("p", {}, "Everything in one file: public and community-only words, every recording, suggestions, team and switch settings. Make one at least once a month."),
        h("div", { class: "sheet-actions" }, h("button", { class: "btn", type: "button", onclick: run(() => exportJson(true), "Building the backup") }, h("span", { svg: ICONS.download }), "Download full backup")))));
}

async function importSeed() {
  const todo = S.entries.filter(e => !e.inDb);
  for (let i = 0; i < todo.length; i += 400) {
    const batch = writeBatch(db);
    todo.slice(i, i + 400).forEach(e => {
      const { seed, inDb, coll, id, search, searchMeaning, ...rest } = e;
      batch.set(doc(db, "entries", e.ref), { ...rest, audio: [], importedFromSeed: true, createdAt: serverTimestamp(), createdBy: me() });
    });
    await batch.commit();
  }
  const max = Math.max(0, ...S.entries.map(e => refNumber(e.ref)));
  await setDoc(doc(db, "meta", "counters"), { nextRef: max + 1 }, { merge: true }).catch(e => console.warn("Counter not updated", e));
  await setDoc(doc(db, "settings", "site"), { seedImported: true, seedImportedAt: serverTimestamp() }, { merge: true }).catch(e => console.warn("Site flag not saved", e));
  await audit("import-built-in-words", "", `${todo.length} words`);
  await loadAll(); render();
  return `Imported ${todo.length} words.`;
}

async function assignRefs() {
  const todo = S.entries.filter(e => e.inDb && !e.ref).sort((a, b) => (a.publishedAt?.seconds || 0) - (b.publishedAt?.seconds || 0));
  for (const e of todo) {
    const ref = await nextRef();
    await updateDoc(doc(db, e.coll, e.id), { ref });
    e.ref = ref;
  }
  await audit("assign-numbers", "", `${todo.length} words`);
  await loadAll(); render();
  return `Numbered ${todo.length} words.`;
}

const clean = e => { const { seed, inDb, coll, search, searchMeaning, ...rest } = e; return { ...rest, visibility: coll === "private_entries" ? "community-only" : "public" }; };
const stamp = () => new Date().toISOString().slice(0, 10);
function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

async function exportJson(full) {
  const out = {
    dictionary: SITE.name, compiler: SITE.compiler, variety: SITE.variety, languageTag: SITE.languageTag,
    licence: SITE.licence, exportedAt: new Date().toISOString(), exportedBy: me(), format: "ezd-export/1",
    entries: [...S.entries].sort(compareEntries).map(clean)
  };
  if (full) {
    const grab = async c => (await getDocs(collection(db, c)).catch(() => ({ docs: [] }))).docs.map(d => ({ id: d.id, ...d.data() }));
    Object.assign(out, {
      audio: await grab("audio"), privateAudio: await grab("private_audio"),
      suggestions: await grab("suggestions"), team: await grab("roles"),
      settings: await grab("settings"), activity: await grab("audit")
    });
  }
  download(`ezechime-enuani-${full ? "full-backup" : "words"}-${stamp()}.json`, JSON.stringify(out, null, 1), "application/json");
  if (full) await audit("full-backup", "", `${out.entries.length} words, ${out.audio.length + out.privateAudio.length} recordings`);
  return full ? `Backup downloaded: ${out.entries.length} words and ${out.audio.length + out.privateAudio.length} recordings.` : `Downloaded ${out.entries.length} words.`;
}

async function exportCsv() {
  const cols = ["ref", "term", "variants", "partOfSpeech", "meaning", "category", "number", "tone", "examples", "village", "source", "notes", "culturalExplanation", "visibility", "recordings"];
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [cols.join(",")].concat([...S.entries].sort(compareEntries).map(clean).map(e => cols.map(c =>
    esc(c === "variants" ? (e.variants || []).join("; ") : c === "examples" ? (e.examples || []).map(x => `${x.text} = ${x.translation}`).join(" | ") : c === "recordings" ? (e.audio || []).length : e[c])).join(",")));
  download(`ezechime-enuani-words-${stamp()}.csv`, "﻿" + rows.join("\r\n"), "text/csv;charset=utf-8");
  return `Downloaded ${S.entries.length} words as CSV.`;
}

async function exportLift() {
  const x = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const L = SITE.languageTag;
  const entries = [...S.entries].sort(compareEntries).map(e => `  <entry id="${x(e.ref || e.id)}">
    <lexical-unit><form lang="${L}"><text>${x(e.term)}</text></form></lexical-unit>${(e.variants || []).map(v => `
    <variant><form lang="${L}"><text>${x(v)}</text></form></variant>`).join("")}${e.standardForm ? `
    <citation><form lang="ig"><text>${x(e.standardForm)}</text></form></citation>` : ""}
    <sense id="${x((e.ref || e.id) + "-1")}">${e.partOfSpeech ? `
      <grammatical-info value="${x(e.partOfSpeech)}"/>` : ""}
      <gloss lang="en"><text>${x(e.meaning)}</text></gloss>${(e.examples || []).map(ex => `
      <example><form lang="${L}"><text>${x(ex.text)}</text></form><translation><form lang="en"><text>${x(ex.translation)}</text></form></translation></example>`).join("")}
      <trait name="semantic-domain" value="${x(e.category)}"/>
    </sense>${e.notes ? `
    <note><form lang="en"><text>${x(e.notes)}</text></form></note>` : ""}${e.culturalExplanation ? `
    <note type="encyclopedic"><form lang="en"><text>${x(e.culturalExplanation)}</text></form></note>` : ""}
  </entry>`).join("\n");
  download(`ezechime-enuani-${stamp()}.lift`, `<?xml version="1.0" encoding="UTF-8"?>\n<lift version="0.13" producer="${x(SITE.name)}">\n${entries}\n</lift>\n`, "application/xml");
  return `Downloaded ${S.entries.length} words in LIFT format.`;
}

/* ---------- Team ---------- */

function viewTeam() {
  const email = h("input", { class: "input", type: "email", placeholder: "Their email address", "aria-label": "Email address" });
  const role = h("select", { class: "input", "aria-label": "Role" },
    [["editor", "Editor: adds and corrects words"], ["recorder", "Recorder: records pronunciations"], ["reviewer", "Reviewer: checks suggestions"], ["admin", "Administrator: everything, including team and switches"]]
      .map(([v, l]) => h("option", { value: v }, l)));
  const status = h("p", { class: "status-line", role: "status" });
  const add = h("button", { class: "btn", type: "button" }, "Add to team");
  add.addEventListener("click", async () => {
    const addr = email.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) { status.className = "status-line err"; status.textContent = "Type a full email address."; return; }
    try {
      await setDoc(doc(db, "roles", addr), { role: role.value, addedBy: me(), addedAt: serverTimestamp() });
      await audit("add-team-member", addr, role.value);
      await loadAll(); render();
    } catch (err) { status.className = "status-line err"; status.textContent = "Not added: " + friendly(err); }
  });
  return h("div", {},
    h("section", { class: "panel card" }, h("h3", {}, "Add someone"),
      h("p", {}, "They then open this page, choose Invited to the team, create an account with the same email, and confirm it from their inbox."),
      h("div", { class: "toolbar", style: "margin-top:14px" }, email, role, add), status),
    h("div", { class: "panel tight", style: "margin-top:16px" }, h("table", { class: "table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Email"), h("th", {}, "Role"), h("th", {}, ""))),
      h("tbody", {},
        h("tr", {}, h("td", {}, OWNER_EMAIL), h("td", {}, "Founding administrator"), h("td", {})),
        S.team.map(t => h("tr", {}, h("td", {}, t.email), h("td", {}, roleName(t.role)),
          h("td", {}, h("button", { class: "btn quiet", type: "button", onclick: async () => {
            if (!confirm(`Remove ${t.email} from the team?`)) return;
            try { await deleteDoc(doc(db, "roles", t.email)); await audit("remove-team-member", t.email); await loadAll(); render(); }
            catch (err) { alert("Not removed: " + friendly(err)); }
          } }, "Remove"))))))),
    h("section", { class: "panel card", style: "margin-top:16px" }, h("h3", {}, "Succession"),
      h("p", {}, "Add at least one more administrator, so the dictionary never depends on one person or one password. Keep a full backup with someone you trust.")));
}

/* ---------- Activity ---------- */

function viewActivity() {
  const box = h("div", { class: "panel tight" }, h("p", { class: "status-line", style: "padding:16px 20px" }, "Loading activity…"));
  getDocs(query(collection(db, "audit"), orderBy("at", "desc"), limit(150))).then(snap => {
    if (!snap.size) { box.replaceChildren(h("p", { class: "empty" }, "No activity recorded yet.")); return; }
    box.replaceChildren(...snap.docs.map(d => {
      const a = d.data();
      return h("div", { class: "log-item" }, h("time", {}, a.at?.seconds ? new Date(a.at.seconds * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Just now"),
        h("span", {}, h("b", {}, a.actor), ` ${describe(a.action)} `, a.target ? h("b", {}, a.target) : "", a.details ? ` (${a.details})` : ""));
    }));
  }).catch(err => box.replaceChildren(h("p", { class: "empty" }, "Activity could not be loaded: " + friendly(err))));
  return box;
}
const describe = a => ({
  "add-word": "added", "edit-word": "edited", "delete-word": "deleted", "change-visibility": "changed who can see",
  "add-recording": "recorded", "delete-recording": "deleted a recording of", "approve-suggestion": "approved a suggestion as",
  "reject-suggestion": "rejected suggestion", "feature-switch": "switched feature", "import-built-in-words": "imported built-in words",
  "assign-numbers": "assigned reference numbers", "bulk-add": "added many words", "add-story": "added story", "edit-story": "edited story", "full-backup": "made a full backup", "add-team-member": "added to the team",
  "remove-team-member": "removed from the team"
}[a] || a);

function friendly(err) {
  const c = err?.code || "";
  if (c.includes("permission-denied")) return "your role does not allow this, or the security rules are not published yet.";
  if (c.includes("unavailable")) return "no connection. Try again when you are online.";
  return err?.message || String(err);
}
