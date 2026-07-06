/**
 * layout-audit.js — deterministic layout defect detector.
 *
 * Detects the mechanical share of "a human would instantly see this is broken":
 *   - document-overflow-x   page scrolls horizontally
 *   - text-overflow-x       text juts out of its box (overflow visible)
 *   - text-clipped-x        text cut off horizontally without ellipsis
 *   - text-clipped-y        text cut off vertically (non-scrollable box)
 *   - viewport-escape       positioned element extends beyond the viewport
 *   - dialog-oversize       dialog/fixed overlay taller or wider than the viewport
 *   - text-overlap          two text-bearing leaves visually overlap (same layer
 *                           only — content under an open dialog is not a defect)
 *   - click-blocked         interactive element's center is covered by an unrelated
 *                           element (info-level: expected while an overlay is open)
 *
 * Usage (Playwright):   const report = await page.evaluate(fs.readFileSync('layout-audit.js','utf8'));
 * Usage (MCP evaluate / DevTools console): paste the file; the last expression is the report.
 * Returns { url, viewport, elementsScanned, counts, violations: [{type, severity, message, path, rect}] }.
 */
(() => {
  const TOL = 2;                 // px tolerance for off-by-a-pixel rendering
  const MAX_ELEMENTS = 5000;     // scan cap for huge pages
  const MAX_TEXT_LEAVES = 800;   // overlap check population cap
  const MAX_VIOLATIONS = 50;
  const violations = [];

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const cssPath = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.id) { parts.unshift(`${part}#${node.id}`); break; }
      const cls = [...node.classList].slice(0, 2).join('.');
      if (cls) part += `.${cls}`;
      const parent = node.parentElement;
      if (parent) {
        const siblings = [...parent.children].filter((c) => c.tagName === node.tagName);
        if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(' > ');
  };

  const snippet = (el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);

  const add = (type, severity, el, message) => {
    if (violations.length >= MAX_VIOLATIONS) return;
    const r = el.getBoundingClientRect();
    violations.push({
      type,
      severity, // 'error' | 'warning' | 'info'
      message,
      path: cssPath(el),
      text: snippet(el),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    });
  };

  const isVisible = (el, style, rect) =>
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    parseFloat(style.opacity) > 0.05 &&
    rect.width > 0 && rect.height > 0 &&
    !el.closest('[aria-hidden="true"]');

  const hasDirectText = (el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);

  const scrollable = (v) => v === 'auto' || v === 'scroll';

  // Nearest overlay ancestor (fixed-position or dialog). Text in different layers
  // legitimately overlaps (modal over page content), so overlap is only compared
  // within the same layer.
  const layerRootOf = (el) => {
    let n = el;
    while (n && n !== document.body) {
      if (n.matches('dialog, [role="dialog"], [role="alertdialog"]')) return n;
      if (getComputedStyle(n).position === 'fixed') return n;
      n = n.parentElement;
    }
    return null;
  };

  // ---- document-level ----
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + TOL) {
    add('document-overflow-x', 'error', doc,
      `page scrolls horizontally (scrollWidth ${doc.scrollWidth} > viewport ${doc.clientWidth})`);
  }

  // ---- element scan ----
  const all = [...document.querySelectorAll('body *')].slice(0, MAX_ELEMENTS);
  const textLeaves = [];
  const interactive = [];

  for (const el of all) {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (!isVisible(el, style, rect)) continue;

    const directText = hasDirectText(el);

    if (directText) {
      // Horizontal text trouble
      if (el.scrollWidth > el.clientWidth + TOL && !scrollable(style.overflowX)) {
        if (style.overflowX === 'visible') {
          add('text-overflow-x', 'error', el,
            `text extends ${el.scrollWidth - el.clientWidth}px past its box`);
        } else if (style.textOverflow !== 'ellipsis') {
          add('text-clipped-x', 'error', el,
            `text cut off horizontally without ellipsis (${el.scrollWidth - el.clientWidth}px hidden)`);
        }
      }
      // Vertical clipping (line-clamp is a legitimate clip)
      if (
        el.scrollHeight > el.clientHeight + TOL * 2 &&
        !scrollable(style.overflowY) &&
        style.overflowY !== 'visible' &&
        style.webkitLineClamp === 'none'
      ) {
        add('text-clipped-y', 'warning', el,
          `text cut off vertically (${el.scrollHeight - el.clientHeight}px hidden)`);
      }
      if (textLeaves.length < MAX_TEXT_LEAVES && el.children.length <= 2) {
        textLeaves.push({ el, rect, layer: layerRootOf(el) });
      }
    }

    // Positioned elements escaping the viewport
    if (style.position === 'fixed' || style.position === 'absolute') {
      if (rect.right > vw + TOL || rect.left < -TOL) {
        add('viewport-escape', 'warning', el,
          `positioned element extends horizontally outside the viewport (left ${Math.round(rect.left)}, right ${Math.round(rect.right)}, viewport ${vw})`);
      }
    }

    // Dialogs / fixed overlays larger than the viewport
    const isDialog = el.matches('dialog, [role="dialog"], [role="alertdialog"]');
    if (isDialog || (style.position === 'fixed' && rect.width * rect.height > vw * vh * 0.15)) {
      if (rect.height > vh + TOL || rect.width > vw + TOL) {
        add('dialog-oversize', 'error', el,
          `dialog/overlay exceeds viewport (${Math.round(rect.width)}x${Math.round(rect.height)} vs ${vw}x${vh}) — content may be unreachable`);
      }
    }

    if (
      el.matches('a[href], button, input, select, textarea, [role="button"], [role="link"], [role="menuitem"], [tabindex]:not([tabindex="-1"])') &&
      rect.top < vh && rect.bottom > 0 && rect.left < vw && rect.right > 0
    ) {
      interactive.push({ el, rect });
    }
  }

  // ---- text-on-text overlap (nearly always a defect) ----
  const OVERLAP_MIN = 6; // px in both axes before we call it an overlap
  outer:
  for (let i = 0; i < textLeaves.length; i++) {
    for (let j = i + 1; j < textLeaves.length; j++) {
      if (violations.length >= MAX_VIOLATIONS) break outer;
      const a = textLeaves[i], b = textLeaves[j];
      if (a.layer !== b.layer) continue;
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (ox > OVERLAP_MIN && oy > OVERLAP_MIN) {
        add('text-overlap', 'error', a.el,
          `text overlaps text of "${cssPath(b.el)}" ("${snippet(b.el)}") by ${Math.round(ox)}x${Math.round(oy)}px`);
      }
    }
  }

  // ---- click-blocked interactive elements ----
  // Info severity: legitimately triggered by open overlays for background content.
  for (const { el, rect } of interactive) {
    if (violations.length >= MAX_VIOLATIONS) break;
    const cx = Math.max(0, Math.min(vw - 1, rect.left + rect.width / 2));
    const cy = Math.max(0, Math.min(vh - 1, rect.top + rect.height / 2));
    const hit = document.elementFromPoint(cx, cy);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
      add('click-blocked', 'info', el,
        `center point is covered by "${cssPath(hit)}" — expected if an overlay is open, otherwise a defect`);
    }
  }

  const counts = {};
  for (const v of violations) counts[v.type] = (counts[v.type] || 0) + 1;

  return {
    url: location.href,
    viewport: { width: vw, height: vh },
    elementsScanned: all.length,
    counts,
    violations,
  };
})();
