// Text that is hard to read: contrast between a text's colour and the background colour actually behind it (WCAG ratio).
// Returns ["ratio 1.3: "This week" (#E3D8BE on #EFE2C4)", ...] for visible text below 3:1. Background images (chalkboard
// texture) are skipped: an element whose nearest painted background is an image is checked against that element's colour.
(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(",").map((x) => parseFloat(x)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = ({ r, g, b }) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  const bgOf = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e); const c = parse(cs.backgroundColor);
      if (c && c.a > 0.5) return c;
      if (cs.backgroundImage && cs.backgroundImage !== "none" && !cs.backgroundImage.startsWith("url(\"data:image/svg")) {
        // a texture or gradient: use its first colour if it is a gradient, else give up
        const g = cs.backgroundImage.match(/rgba?\([^)]+\)/); if (g) { const c2 = parse(g[0]); if (c2 && c2.a > 0.5) return c2; }
      }
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const out = [];
  const seen = new Set();
  document.querySelectorAll("body *").forEach((el) => {
    if (out.length > 30) return;
    const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!direct) return;
    if (!/[\p{L}\p{N}]/u.test(el.textContent)) return;   // emoji-only text draws in its own colours
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || +cs.opacity === 0 || el.closest("[hidden],[aria-hidden=true]")) return;
    if (el.closest("details:not([open])") && !el.closest("summary")) return;
    if (el.closest(".chart, svg, .led, .led-run, .stamp")) return;
    const fg = parse(cs.color); if (!fg) return;
    let op = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    const bg = bgOf(el);
    const f = { r: fg.r * fg.a * op + bg.r * (1 - fg.a * op), g: fg.g * fg.a * op + bg.g * (1 - fg.a * op), b: fg.b * fg.a * op + bg.b * (1 - fg.a * op) };
    const k = ratio(f, bg);
    if (k < 3) { const t = el.textContent.trim().slice(0, 40); const key = t + hex(f) + hex(bg); if (!seen.has(key)) { seen.add(key); out.push(`ratio ${k.toFixed(1)}: "${t}" (${hex(f)} on ${hex(bg)})`); } }
  });
  return out;
})()
