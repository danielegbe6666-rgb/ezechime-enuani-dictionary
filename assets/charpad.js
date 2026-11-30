// Special-letter keypad for Igbo / Énuani spelling.
// Tap a letter to type it where the cursor is. Tone buttons add a tone mark to the letter just typed,
// so any letter, including dotted ones (ọ́, ụ̀, ị̄), can carry a tone.
const GROUPS = [
  { name: "Dotted letters", keys: ["ị", "ọ", "ụ", "ṅ", "Ị", "Ọ", "Ụ", "Ṅ"] },
  { name: "Add a tone to the letter before", tone: true, keys: [["́", "High ´"], ["̀", "Low `"], ["̄", "Step ¯"], ["̂", "Fall ^"], ["̃", "Tilde ~"], ["̈", "Two dots ¨"]] },
  { name: "Ready-made letters", keys: ["á", "à", "ā", "é", "è", "ē", "í", "ì", "ī", "ó", "ò", "ō", "ú", "ù", "ū", "ń", "ǹ", "ä", "ë", "ï", "ö", "ü"] }
];

let target = null;
document.addEventListener("focusin", e => {
  const el = e.target;
  if (el.matches?.("input[type=text], input:not([type]), input[type=search], textarea") && !el.closest(".charpad")) target = el;
});

function insert(text) {
  const el = target && document.contains(target) ? target : null;
  if (!el) return false;
  const start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? el.value.length;
  let value = el.value.slice(0, start) + text + el.value.slice(end);
  let caret = start + text.length;
  // Keep letters composed (NFC) so the stored spelling is consistent, and keep the caret in place.
  const before = value.slice(0, caret).normalize("NFC");
  value = before + value.slice(caret).normalize("NFC");
  caret = before.length;
  el.value = value;
  el.focus();
  el.setSelectionRange(caret, caret);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

export function charPad({ compact = false } = {}) {
  const pad = document.createElement("div");
  pad.className = "charpad" + (compact ? " compact" : "");
  const toggle = document.createElement("button");
  toggle.type = "button"; toggle.className = "charpad-toggle"; toggle.setAttribute("aria-expanded", String(!compact));
  toggle.textContent = "Special letters: ị ọ ụ ṅ and tone marks";
  const body = document.createElement("div");
  body.className = "charpad-body"; body.hidden = compact;
  toggle.addEventListener("click", () => { body.hidden = !body.hidden; toggle.setAttribute("aria-expanded", String(!body.hidden)); });
  const note = document.createElement("p");
  note.className = "charpad-note"; note.setAttribute("role", "status");
  note.textContent = "Tap a box to type in it, then tap a letter.";
  GROUPS.forEach(g => {
    const row = document.createElement("div");
    row.className = "charpad-row";
    const label = document.createElement("span");
    label.className = "charpad-label"; label.textContent = g.name;
    const keys = document.createElement("div");
    keys.className = "charpad-keys";
    g.keys.forEach(k => {
      const [ch, title] = Array.isArray(k) ? k : [k, k];
      const b = document.createElement("button");
      b.type = "button"; b.className = "charpad-key" + (g.tone ? " tone" : "");
      b.textContent = g.tone ? "◌" + ch : ch;
      b.title = title; b.setAttribute("aria-label", g.tone ? `Add ${title.split(" ")[0].toLowerCase()} tone mark` : `Type ${ch}`);
      // mousedown/pointerdown would move focus away from the text box; stop that.
      b.addEventListener("pointerdown", e => e.preventDefault());
      b.addEventListener("mousedown", e => e.preventDefault());
      b.addEventListener("click", () => {
        if (!insert(ch)) note.textContent = "Tap the box you are typing in first, then tap the letter.";
        else note.textContent = "Tap a box to type in it, then tap a letter.";
      });
      keys.append(b);
    });
    row.append(label, keys);
    body.append(row);
  });
  const tip = document.createElement("p");
  tip.className = "charpad-note";
  tip.textContent = "Typing a lot? On Android, add the Igbo keyboard: Settings, then Gboard, then Languages, then Igbo. Switch keyboards with the globe key.";
  body.append(note, tip);
  pad.append(toggle, body);
  return pad;
}
