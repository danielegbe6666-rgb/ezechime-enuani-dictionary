// "Aa" text size menu. The choice is saved on this device and applied before the page draws.
const SIZES = [["0.9", "Smaller"], ["1", "Standard"], ["1.15", "Large"], ["1.3", "Extra large"]];
const KEY = "ezd-text-scale";

export function mountTextSize(box) {
  if (!box) return;
  const current = () => { try { return localStorage.getItem(KEY) || "1"; } catch { return "1"; } };
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "icon-btn textsize-btn";
  btn.setAttribute("aria-label", "Text size"); btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = '<span class="small">A</span><span class="big">A</span>';
  const menu = document.createElement("div");
  menu.className = "textsize-menu"; menu.hidden = true; menu.setAttribute("role", "dialog"); menu.setAttribute("aria-label", "Text size");
  const label = document.createElement("p"); label.className = "textsize-label";
  const opts = document.createElement("div"); opts.className = "textsize-options";
  SIZES.forEach(([v, name], i) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = "A"; b.style.fontSize = (0.85 + i * 0.22) + "rem";
    b.setAttribute("aria-label", name);
    b.addEventListener("click", () => { apply(v); draw(); });
    opts.append(b);
  });
  const h = document.createElement("h2"); h.textContent = "Text size";
  menu.append(h, opts, label);
  function apply(v) {
    document.documentElement.style.setProperty("--user-scale", v);
    try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
  }
  function draw() {
    const v = current();
    [...opts.children].forEach((b, i) => b.setAttribute("aria-pressed", String(SIZES[i][0] === v)));
    label.textContent = `${(SIZES.find(s => s[0] === v) || SIZES[1])[1]}. Saved on this device.`;
  }
  btn.addEventListener("click", () => {
    menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden));
    if (!menu.hidden) { draw(); opts.querySelector('[aria-pressed="true"]')?.focus(); }
  });
  document.addEventListener("click", e => { if (!box.contains(e.target)) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { menu.hidden = true; btn.focus(); } });
  box.append(btn, menu);
}
