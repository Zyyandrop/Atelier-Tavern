import DOMPurify from "dompurify";

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Cleans HTML that came with a card, a script or a reply. No script, handler,
 * frame or form survives; styles do, and stay inside the shadow root they are
 * shown in.
 */
export function sanitizeHtml(html: string): string {
  if (!DOMPurify.isSupported) return escapeHtml(html);
  return DOMPurify.sanitize(html, {
    FORCE_BODY: true,
    FORBID_TAGS: ["form", "base", "link", "meta", "iframe", "object", "embed"],
    FORBID_ATTR: ["action", "formaction", "ping", "srcset"],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

/** Styles every shown fragment starts from. A look recolours it through the variables. */
const FRAGMENT_CSS = `<style>
  :host { display: block; contain: content; color: inherit; font: inherit; }
  * { box-sizing: border-box; max-width: 100%; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
  img, video { height: auto; }
  a { color: var(--accent); }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 4px 8px; border-bottom: 1px solid var(--border); text-align: left; }
  td { font-variant-numeric: tabular-nums; }
  small { font-size: max(12px, 0.875em); color: var(--muted); }
  .muted { color: var(--muted); }
  /* 2077: a box without colours of its own is a readout of the machine, with small labels and large values */
  :host-context([data-look="2077"]) [style*="border"]:not([style*="background"]) {
    display: flex; flex-wrap: wrap; gap: 10px 26px; padding: 13px 18px 12px !important; border: 0 !important;
    border-radius: 0 0 var(--n-cut) 0 !important; corner-shape: bevel; opacity: 1 !important;
    background: var(--n-read); box-shadow: inset 0 0 0 1px var(--accent-border), inset 4px 0 0 var(--accent-border);
    color: var(--accent); font-family: var(--font-figure);
  }
  :host-context([data-look="2077"]) .pair { display: grid; gap: 1px; }
  :host-context([data-look="2077"]) .pair-label { font-size: 12px; color: var(--text-2); }
  :host-context([data-look="2077"]) .pair-value { font-size: 21px; font-weight: 700; line-height: 1.25; }
  :host-context([data-look="2077"]) .pair-gap { display: none; }
</style>`;

/** "Time: dusk · Place: harbour" in parts, so that a look can set labels and values apart. The words stay as they are. */
function markPairs(root: ShadowRoot): void {
  for (const box of root.querySelectorAll<HTMLElement>("div, p, span")) {
    if (box.childNodes.length !== 1 || box.firstChild?.nodeType !== Node.TEXT_NODE) continue;
    const parts = (box.textContent ?? "").split(/(\s*[·|｜]\s*)/);
    const pairs = parts.map((part) => /^(\s*[^：:·|｜]{1,10}[：:]\s*)(\S.*)$/s.exec(part));
    if (parts.length < 3 || !parts.every((_, i) => i % 2 || pairs[i])) continue;
    const span = (name: string, ...inside: Array<string | Node>) => {
      const el = Object.assign(document.createElement("span"), { className: name });
      el.append(...inside);
      return el;
    };
    box.replaceChildren(...parts.map((part, i) => i % 2
      ? span("pair-gap", part)
      : span("pair", span("pair-label", pairs[i]![1]), span("pair-value", pairs[i]![2]))));
  }
}

/** Shows a fragment inside `host`, apart from the app's own styles and scripts. */
export function renderFragment(host: HTMLElement, html: string, isPlainText = false): void {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    FRAGMENT_CSS + (isPlainText ? `<pre>${escapeHtml(html)}</pre>` : sanitizeHtml(html));
  // A plain frame without colours of its own: a look may draw it its own way, with ::part(box)
  for (const box of shadow.querySelectorAll<HTMLElement>("[style*=border]")) {
    const { borderStyle, borderColor, background, backgroundColor, backgroundImage } = box.style;
    const plain = borderStyle && borderStyle !== "none" && (!borderColor || /^(currentcolor|initial)$/i.test(borderColor));
    if (plain && !background && !backgroundColor && !backgroundImage && !box.style.color && !box.querySelector("[style*=color], font, table, img")) box.part.add("box");
  }
  markPairs(shadow);
  for (const link of shadow.querySelectorAll("a[href]")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer nofollow");
  }
}
