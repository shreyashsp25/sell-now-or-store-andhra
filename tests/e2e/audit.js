() => {
  const issues = [];
  // an open bottom sheet / dialog covers the page: check only what is inside it
  const modal = document.querySelector(".sheet");
  const inScope = (el) => !modal || modal.contains(el);
  // content of a closed <details> is not shown (Chrome still lays it out): skip it, but keep its <summary>
  // any closed <details> above it hides it, unless it is that details' own <summary> (a summary inside a folded fold is
  // hidden too); the browser's own visibility check when it has one
  const folded = (el) => {
    if (el.checkVisibility && !el.checkVisibility()) return true;
    for (let d = el.closest("details:not([open])"); d; d = d.parentElement && d.parentElement.closest("details:not([open])")) {
      const own = d.querySelector(":scope > summary");
      if (!(own && own.contains(el))) return true;
    }
    return false;
  };
  const vis = (el) => { if (folded(el)) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && parseFloat(s.opacity || "1") > 0.05; };
  const name = (el) => (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : el.tagName.toLowerCase()) + ` "${(el.innerText || el.textContent || "").trim().slice(0, 30)}"`;
  const fixed = (el) => el.closest(".appbar, .tabbar, .led");
  const scrollers = ".led, .opts, .table-wrap, .seg.scroll, .chart";
  // 1. page must not scroll sideways
  if (document.documentElement.scrollWidth > innerWidth + 1) issues.push(`page is wider than the screen (${document.documentElement.scrollWidth} > ${innerWidth})`);
  // 2. text cut off inside its box
  for (const el of document.querySelectorAll("body *")) {
    if (!vis(el) || el.closest(scrollers) || ["INPUT", "SELECT", "TEXTAREA", "OPTION", "svg", "path", "HTML", "BODY"].includes(el.tagName) || el.closest("svg")) continue;
    const s = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && s.overflowX !== "auto" && s.overflowX !== "scroll" && el.children.length === 0)
      issues.push(`text too wide for its box: ${name(el)} (${el.scrollWidth}>${el.clientWidth})`);
  }
  // 3. elements sticking out of their card
  for (const card of document.querySelectorAll(".card, .patti, .board, .auth-card, .sheet")) {
    if (!vis(card) || !inScope(card)) continue;
    const c = card.getBoundingClientRect();
    for (const el of card.querySelectorAll("*")) {
      if (!vis(el) || el.closest(scrollers) || el.closest("svg") || el.closest(".tag")) continue;
      const r = el.getBoundingClientRect();
      if (r.right > c.right + 1.5 || r.left < c.left - 1.5) issues.push(`sticks out of its card: ${name(el)} (${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(c.left)}..${Math.round(c.right)})`);
    }
  }
  // 4. text pieces drawn on top of each other
  const leaves = [...document.querySelectorAll("body *")].filter((el) => inScope(el) && vis(el) && !fixed(el) && !el.closest(scrollers) && !el.closest("svg") &&
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) );
  // measure the actual text lines (a wrapped sentence is several boxes, not one big box)
  const emojiOnly = (el) => /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u.test(el.textContent);
  const lineBoxes = (el) => { if (emojiOnly(el)) return [el.getBoundingClientRect()]; const out = []; for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) {
    const r = document.createRange(); r.selectNodeContents(n); out.push(...r.getClientRects()); } return out; };
  const boxes = leaves.map(lineBoxes);
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const a = leaves[i], b = leaves[j];
    if (a.contains(b) || b.contains(a)) continue;
    let hit = false;
    for (const r1 of boxes[i]) for (const r2 of boxes[j]) {
      const ox = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left), oy = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
      if (ox > 2 && oy > Math.max(4, 0.3 * Math.min(r1.height, r2.height))) hit = true;
    }
    if (hit) issues.push(`overlap: ${name(a)} with ${name(b)}`);
  }
  // 5. drawings: labels inside the picture
  for (const svg of document.querySelectorAll("svg.tarazu, svg.sack")) {
    const vb = svg.viewBox.baseVal;
    for (const tx of svg.querySelectorAll("text")) { const b = tx.getBBox();
      if (b.x < vb.x - 1 || b.x + b.width > vb.x + vb.width + 1) issues.push(`drawing label cut off: "${tx.textContent}" (${Math.round(b.x)}..${Math.round(b.x + b.width)} of ${vb.width})`); }
    const texts = [...svg.querySelectorAll("text")].map((t) => [t, t.getBBox()]);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const [ta, a] = texts[i], [tb, b] = texts[j];
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (ox > 2 && oy > 2) issues.push(`drawing labels overlap: "${ta.textContent}" / "${tb.textContent}"`);
    }
  }
  // 6. the last thing on the page must not hide under the tab bar
  const bar = document.querySelector(".tabbar");
  if (bar) {
    scrollTo(0, document.documentElement.scrollHeight);
    const items = [...document.querySelectorAll(".content > *, .content .stack > *")].filter(vis);
    const last = items[items.length - 1];
    if (last && last.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1) issues.push(`last item hidden under the tab bar: ${name(last)}`);
    scrollTo(0, 0);
  }
  return [...new Set(issues)];
}
