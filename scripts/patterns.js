/*
 * taste-lint pattern checks: common UI mistakes that tokens can't catch, checked from the rendered page.
 * Each check is a plain rule on what the browser renders, so the same page always gives the same result.
 *
 * Forms:  placeholder used as the label · more than one filled button in a form · error message far from its field
 * Nav:    mixed icon sizes · mixed icon styles · word badges ("New", "Beta") · active item marked several ways · Settings mid-list
 * Lists:  every row repeats its field labels · amounts don't line up · every status gets a colour · rows as separate cards
 *
 * patternChecks runs inside the page (page.evaluate), so it must not use anything from outside its own body.
 * It returns [{ value, detail, fix, count, box, text }], one entry per pattern found.
 */
function patternChecks(ignore) {
  const found = new Map();
  const report = (value, el, detail, fix) => {
    if (!found.has(value)) {
      const r = el.getBoundingClientRect();
      found.set(value, { value, detail, fix, count: 0, text: (el.textContent || el.getAttribute('placeholder') || '').trim().slice(0, 40), box: { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height } });
    }
    found.get(value).count++;
  };

  // ---------- helpers ----------
  const parse = (s) => { const m = s && s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lab = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const R = f(r), G = f(g), B = f(b);
    const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, Y = R * 0.2126 + G * 0.7152 + B * 0.0722, Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
    const k = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return { L: 116 * k(Y) - 16, a: 500 * (k(X) - k(Y)), b: 200 * (k(Y) - k(Z)) };
  };
  const chroma = (c) => { const l = lab(c); return Math.hypot(l.a, l.b); };
  const dE = (c1, c2) => { const a = lab(c1), b = lab(c2); return Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b); };
  const key = (c) => `${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)}`;
  const visible = (el) => {
    if (!el || (ignore && el.closest(ignore))) return false;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const box = (el) => el.getBoundingClientRect();
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/ /g, ' ').trim();
  const text = (el) => (el.innerText || el.textContent || '').replace(/ /g, ' ').trim();
  const solidBg = (el) => {
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a >= 0.9) return c; }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const all = (sel, root = document) => [...root.querySelectorAll(sel)].filter(visible);
  const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=range]):not([type=color]):not([type=file]), textarea, select';
  // The block a set of fields lives in: the form, or the nearest ancestor holding a field.
  const formOf = (el) => el.closest('form, [role=form], [role=dialog]') || (() => { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (n.querySelector(FIELD)) return n; return null; })();
  const isSearch = (f) => f.type === 'search' || ['searchbox', 'combobox'].includes(f.getAttribute('role')) || f.closest('[role=search]') || /search|find|filter|command|jump to/i.test((f.placeholder || '') + ' ' + (f.getAttribute('aria-label') || '') + ' ' + (f.name || ''));

  // ---------- forms ----------
  const fields = all(FIELD);

  // 1. Placeholder used as the label: the hint disappears as soon as you type.
  const unlabelled = [];
  for (const f of fields) {
    if (!f.placeholder || isSearch(f)) continue;
    const block = formOf(f);
    if (!block || fields.filter((o) => block.contains(o)).length < 2) continue; // a lone field (chat box, newsletter) is fine with a placeholder
    const fb = box(f);
    const labelled = [...(f.labels || [])].some((l) => visible(l) && text(l) && box(l).width > 2)
      || (f.getAttribute('aria-labelledby') || '').split(/\s+/).some((id) => { const l = id && document.getElementById(id); return l && visible(l) && text(l); })
      // a visible line of text just above the field, overlapping it horizontally, reads as its label
      || all('label, span, p, div, legend').some((l) => {
        if (l.contains(f) || !ownText(l)) return false;
        const lb = box(l);
        return lb.bottom <= fb.top + 2 && fb.top - lb.bottom <= 24 && lb.right > fb.left && lb.left < fb.right;
      });
    if (!labelled) unlabelled.push(f);
  }
  if (unlabelled.length) {
    const names = unlabelled.slice(0, 3).map((f) => `"${f.placeholder}"`).join(', ');
    report('placeholder-as-label', unlabelled[0], `${unlabelled.length === 1 ? 'Field ' + names + ' has' : unlabelled.length + ' fields (' + names + ') have'} no visible label, only placeholder text that vanishes when you type`, 'Put a visible label above each field and keep the placeholder for an example');
    found.get('placeholder-as-label').count += unlabelled.length - 1;
  }

  // 2. More than one filled button in a form: nothing reads as the main action.
  const groups = new Map();
  for (const b of all('button, [role=button], input[type=submit], input[type=button], a')) {
    const bb = box(b), cs = getComputedStyle(b);
    if (bb.height < 28 || bb.height > 72 || bb.width < 60) continue;
    if (b.tagName === 'A' && !(parseFloat(cs.paddingLeft) >= 8 && (cs.display.includes('block') || cs.display.includes('flex') || cs.display === 'grid'))) continue;
    const bg = parse(cs.backgroundColor);
    const filled = /gradient/.test(cs.backgroundImage) || (bg && bg.a >= 0.9 && dE(bg, solidBg(b.parentElement)) > 12);
    if (!filled) continue;
    const form = formOf(b);
    if (!form) continue;
    if (!groups.has(form)) groups.set(form, []);
    groups.get(form).push(b);
  }
  for (const [, list] of groups) {
    if (list.length < 2) continue;
    const names = list.map((b) => `"${(text(b) || b.value || '').slice(0, 24)}"`).join(', ');
    report('competing-buttons', list[1], `${list.length} filled buttons compete in one form: ${names}`, 'Keep one filled main button; make the others outline or text buttons');
  }

  // 3. Error message far from its field: people read the field, not a banner at the top.
  const ERR = /\b(error|invalid|incorrect|failed|wrong|try again|is required|not recogni[sz]ed|(doesn|didn|don)['’]t match)\b/i;
  let errs = all('[role=alert], [aria-live=assertive], body *').filter((e) => {
    if (e.matches(FIELD) || !formOf(e)) return false;
    if (e.matches('[role=alert], [aria-live=assertive]')) return !!text(e);
    return ERR.test(ownText(e));
  });
  errs = errs.filter((e) => !errs.some((o) => o !== e && o.contains(e))); // keep the outermost
  for (const e of errs) {
    const form = formOf(e);
    const near = fields.filter((f) => formOf(f) === form || form.contains(f));
    if (!near.length) continue;
    const said = text(e).toLowerCase();
    const named = near.filter((f) => [f.type, f.name, f.placeholder, f.getAttribute('aria-label'), ...[...(f.labels || [])].map(text)]
      .filter(Boolean).some((w) => w.length > 2 && said.includes(String(w).toLowerCase().replace(/[^a-z ]/g, '').trim().split(' ')[0])));
    const eb = box(e);
    const gap = (f) => { const fb = box(f); return eb.top >= fb.bottom ? eb.top - fb.bottom : fb.top >= eb.bottom ? fb.top - eb.bottom : 0; };
    const d = Math.min(...(named.length ? named : near).map(gap));
    if (d > 40) report('error-far-from-field', e, `Error "${text(e).slice(0, 40)}" sits ${Math.round(d)}px away from the field it's about`, 'Show the message right under the field, and mark that field');
  }

  // ---------- navigation ----------
  const navs = all('nav, [role=navigation], aside').filter((n) => !n.parentElement.closest('nav, [role=navigation], aside'));
  const ITEM = 'a, button, li, [role=link], [role=menuitem], [role=tab]';
  for (const nav of navs) {
    const items = all(ITEM, nav).filter((i) => text(i));
    const leafItems = items.filter((i) => !items.some((o) => o !== i && i.contains(o))); // the <a>, not the <li> around it

    // 4 + 5. Icons: one size, one style.
    const EMOJI = /^\p{Extended_Pictographic}️?$/u;
    const icons = [];
    for (const it of leafItems) {
      for (const s of all('svg, img', it)) { if (!s.parentElement.closest('svg')) icons.push(s); }
      for (const e of all('span, i, div', it)) if (EMOJI.test(ownText(e))) icons.push(e);
    }
    const sized = icons.filter((i) => Math.max(box(i).width, box(i).height) >= 10);
    if (sized.length >= 3) {
      const style = (i) => {
        if (i.tagName === 'IMG') return 'image';
        if (i.tagName !== 'svg') return 'emoji';
        const shapes = [...i.querySelectorAll('path, circle, rect, polygon, ellipse, line, polyline')];
        const filledN = shapes.filter((p) => { const cs = getComputedStyle(p); return cs.fill !== 'none' && (cs.stroke === 'none' || parseFloat(cs.strokeWidth) === 0); }).length;
        return filledN > shapes.length / 2 ? 'filled' : 'outline';
      };
      const sizes = [...new Set(sized.map((i) => Math.round(Math.max(box(i).width, box(i).height))))].sort((a, b) => a - b);
      const styles = [...new Set(sized.map(style))];
      if (sizes.length > 1) report('mixed-icon-sizes', sized.find((i) => Math.round(Math.max(box(i).width, box(i).height)) !== sizes[0]) || sized[0], `Nav icons come in ${sizes.length} sizes: ${sizes.join(', ')}px`, 'Use one icon size across the nav');
      if (styles.length > 1) report('mixed-icon-styles', sized.find((i) => style(i) !== style(sized[0])) || sized[0], `Nav icons mix styles: ${styles.join(', ')}`, 'Use one icon set with one line weight');
    }

    // 6. Word badges ("New", "Beta", "Pro") in the nav. A count can stay; a word nobody acts on goes.
    const words = [];
    for (const it of leafItems) {
      for (const b of all('span, small, em, b, strong, i, div', it)) {
        const t = ownText(b), bb = box(b), cs = getComputedStyle(b), bg = parse(cs.backgroundColor);
        if (!t || t.length > 8 || /^\d+\+?$/.test(t) || bb.height > 24 || !bg || bg.a < 0.3) continue;
        if (dE(bg, solidBg(b.parentElement)) < 4) continue;
        words.push(b);
      }
    }
    if (words.length) {
      report('word-badges', words[0], `Word badges in the nav: ${words.map((w) => `"${ownText(w)}"`).join(', ')}`, 'Drop word badges; keep a count only when something needs the person');
      found.get('word-badges').count += words.length - 1;
    }

    // 7. Active item marked several ways (tinted fill + coloured text + side bar).
    const active = leafItems.find((i) => i.matches('[aria-current]:not([aria-current=false]), .active, .is-active, .current, .selected, [aria-selected=true]'))
      || leafItems.find((i) => i.querySelector('[aria-current]:not([aria-current=false])'));
    if (active) {
      const cs = getComputedStyle(active), bg = parse(cs.backgroundColor), col = parse(cs.color);
      const other = leafItems.find((i) => i !== active && !i.contains(active) && !active.contains(i));
      const otherCol = other && parse(getComputedStyle(other).color);
      let marks = [];
      if (bg && bg.a >= 0.3 && chroma(bg) > 5) marks.push('tinted fill');
      if (col && chroma(col) > 15 && (!otherCol || dE(col, otherCol) > 10)) marks.push('coloured text');
      const inset = /inset/.test(cs.boxShadow) && cs.boxShadow.match(/\)\s+(-?[\d.]+)px/);
      const bar = ['Left', 'Right'].some((s) => parseFloat(cs['border' + s + 'Width']) >= 2) || (inset && Math.abs(parseFloat(inset[1])) >= 2)
        || all('span, div, i', active).some((c) => { const cb = box(c), ab = box(active); return cb.width <= 4 && cb.height >= ab.height * 0.5 && (cb.left - ab.left <= 2 || ab.right - cb.right <= 2) && parse(getComputedStyle(c).backgroundColor)?.a > 0.5; });
      if (bar) marks.push('side bar');
      if (marks.length >= 2) report('loud-active-state', active, `Active nav item is marked ${marks.length} ways: ${marks.join(', ')}`, 'Use one quiet highlight, like a light grey fill');
    }

    // 8. Settings, Help or Log out in the middle of the main items.
    const UTIL = /^(settings|help|help ?(&|and) ?support|support|log ?out|sign ?out|preferences|account)$/i;
    for (const u of leafItems.filter((i) => UTIL.test(text(i)))) {
      const ub = box(u);
      const below = leafItems.some((i) => !UTIL.test(text(i)) && box(i).top >= ub.bottom - 1 && Math.abs(box(i).left - ub.left) < 40);
      if (below) report('settings-mid-nav', u, `"${text(u)}" sits between main nav items`, 'Move Settings and Help to the bottom of the nav, under a divider');
    }
  }

  // ---------- lists ----------
  // A list: 3+ siblings with the same tag and class, stacked one under another.
  const lists = [];
  for (const parent of all('body *')) {
    const kids = [...parent.children].filter(visible);
    if (kids.length < 3) continue;
    const bySig = new Map();
    for (const k of kids) { const s = k.tagName + '.' + (typeof k.className === 'string' ? k.className.split(/\s+/).filter((c) => !/^(is-|active|selected|current)/.test(c)).sort().join('.') : ''); bySig.set(s, [...(bySig.get(s) || []), k]); }
    for (const rows of bySig.values()) {
      if (rows.length < 3) continue;
      const stacked = rows.every((r, i) => i === 0 || box(r).top >= box(rows[i - 1]).bottom - 1);
      if (stacked && rows.every((r) => box(r).height <= 120)) lists.push(rows);
    }
  }
  const MONEY = /(?:^|\s)([-+−]?[$€£¥]\s?\d[\d,]*(?:\.\d+)?|[-+−]?\d[\d,]*\.\d{2}\s?(?:USD|EUR|GBP|CAD)?)\s*$/;
  for (const rows of lists) {
    if (rows.some((r) => r.closest('nav, [role=navigation], aside'))) continue;

    // 9. Every row repeats its field labels ("Merchant:", "Date:").
    const labelsIn = (r) => {
      const out = new Set();
      const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode());) { const m = n.textContent.replace(/ /g, ' ').trim().match(/^([A-Z][A-Za-z ]{1,18}):(\s|$)/); if (m && visible(n.parentElement)) out.add(m[1]); }
      return out;
    };
    const sets = rows.map(labelsIn);
    const shared = [...sets[0]].filter((l) => sets.every((s) => s.has(l)));
    if (shared.length) report('repeated-labels', rows[0], `Every row repeats ${shared.map((l) => `"${l}:"`).join(', ')}`, 'Drop the labels; let position and a column header say what each value is');

    // 10. Amounts that don't line up.
    const amounts = rows.map((r) => {
      const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode());) {
        const t = n.textContent.replace(/ /g, ' '), m = t.trimEnd().match(MONEY);
        if (!m || !visible(n.parentElement)) continue;
        const start = t.trimEnd().length - m[1].length, range = document.createRange();
        range.setStart(n, start); range.setEnd(n, start + m[1].length);
        return range.getBoundingClientRect();
      }
      return null;
    }).filter(Boolean);
    if (amounts.length >= 3) {
      const spread = (k) => Math.max(...amounts.map((a) => a[k])) - Math.min(...amounts.map((a) => a[k]));
      if (spread('right') > 2 && spread('left') > 2) report('ragged-amounts', rows[0], `Amounts in this list don't line up (right edges vary by ${Math.round(spread('right'))}px)`, 'Right-align amounts in one column with tabular numbers');
    }

    // 11. Every status gets its own colour, so none stands out.
    const chips = rows.map((r) => all('span, div, small, em, b, strong', r).find((c) => {
      const t = ownText(c), cb = box(c), bg = parse(getComputedStyle(c).backgroundColor);
      return t && t.length <= 20 && !MONEY.test(t) && cb.height <= 28 && bg && bg.a >= 0.3 && dE(bg, solidBg(c.parentElement)) > 4;
    })).filter(Boolean);
    const coloured = new Set(chips.map((c) => parse(getComputedStyle(c).backgroundColor)).filter((c) => chroma(c) > 8).map(key));
    if (coloured.size >= 3) report('every-status-coloured', chips[0], `Every status has its own colour (${coloured.size} colours), so nothing stands out`, 'Keep colour for the status that needs action; show the rest as plain text');

    // 12. Rows drawn as separate cards with gaps between them.
    const card = (r) => { const cs = getComputedStyle(r); return (parseFloat(cs.borderTopWidth) > 0 || (cs.boxShadow && cs.boxShadow !== 'none')) && parseFloat(cs.borderTopLeftRadius) > 0; };
    const gapped = rows.every((r, i) => i === 0 || box(r).top - box(rows[i - 1]).bottom >= 4);
    const rowLike = rows.every((r) => !r.querySelector('h1, h2, h3, h4, h5, h6') && text(r).length <= 80); // data rows, not feature cards
    if (rows.every(card) && gapped && rowLike) report('rows-as-cards', rows[0], `${rows.length} list rows are drawn as separate cards`, 'Put the rows in one container with thin dividers');
  }

  return [...found.values()];
}

module.exports = { patternChecks };
