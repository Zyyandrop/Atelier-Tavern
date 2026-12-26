// Finds what comes, goes or moves in one step instead of as a movement.
//   ATELIER_POPS=pops.jsonl node scripts/ui/test-chat.mjs     while a test uses the pages, every jump is written down
//   node scripts/ui/pops.mjs pops.jsonl                       the list, most frequent first
import { appendFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** Runs in the page. */
export function watchPops() {
  const FAR = 28; // px in one frame
  const pops = (window.pops = new Map());
  let act = "", since = performance.now();
  const note = (kind, el, extra = "") => {
    const names = [];
    for (let at = el; at && at !== document.body && names.length < 3; at = at.parentElement) names.unshift(at.localName + [...at.classList].slice(0, 3).map((c) => "." + c).join(""));
    const key = `${kind} ${names.join(" > ")}`;
    const had = pops.get(key) ?? { count: 0, act, extra };
    had.count++;
    pops.set(key, had);
  };
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, (e) => {
    const el = e.target.closest?.("button, a, label, input, textarea, [role]") ?? e.target;
    act = `${type === "keydown" ? e.key + " in " : ""}${el.localName ?? ""}.${el.classList?.[0] ?? ""} ${(el.getAttribute?.("aria-label") ?? el.textContent ?? "").trim().slice(0, 24)}`;
  }, true);
  // Movements that end. What turns or breathes for ever is no way to come or go
  const moved = new WeakMap();
  const moving = () => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity && a.playState !== "finished").map((a) => a.effect?.target).filter(Boolean);
  const opening = () => document.getAnimations().some((a) => a.playState !== "finished" && a.effect?.getKeyframes?.().some((k) => k.height ?? k.width ?? k.marginBottom));
  const tick = () => { if (opening()) opens = performance.now(); for (const el of moving()) moved.set(el, performance.now()); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // While something opens or closes, all that lies below it goes along
  let opens = -1e9;
  const recent = (el) => performance.now() - (moved.get(el) ?? -1e9) < 260;
  const inMotion = (el) => {
    for (let at = el; at; at = at.parentElement) if (recent(at)) return true;
    return [...el.querySelectorAll("*")].some(recent);
  };
  const large = ({ width, height, bottom, top, left, right }) => width >= 22 && height >= 18 && bottom > 0 && right > 0 && top < innerHeight && left < innerWidth;
  // The first pictures of a page, and changes of the whole page, which have a movement of their own
  let whole = 0;
  const quiet = () => { if (document.documentElement.dataset.move) whole = performance.now(); return performance.now() - since < 1500 || performance.now() - whole < 200 || document.documentElement.dataset.calm; };
  const begin = () => {
    new MutationObserver((list) => {
      if (quiet()) return;
      const added = new Set(list.flatMap((m) => [...m.addedNodes]).filter((n) => n.nodeType === 1 && n.isConnected && !n.closest("svg, .prose, style, script, .sr-only")));
      if (!added.size) return;
      requestAnimationFrame(() => {
        for (const el of moving()) moved.set(el, performance.now());
        for (const el of added) if (el.isConnected && !added.has(el.parentElement) && large(el.getBoundingClientRect()) && getComputedStyle(el).visibility !== "hidden" && !inMotion(el) && !(el.localName === "img" && !el.complete)) note("comes", el);
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
    new PerformanceObserver((list) => {
      if (quiet()) return;
      for (const entry of list.getEntries()) for (const { node, previousRect: a, currentRect: b } of entry.sources ?? []) {
        const el = node?.nodeType === 1 ? node : node?.parentElement;
        if (!el || Math.max(Math.abs(a.top - b.top), Math.abs(a.left - b.left)) < FAR || performance.now() - opens < 120 || opening() || inMotion(el)) continue;
        note("jumps", el, `${Math.round(b.left - a.left)},${Math.round(b.top - a.top)}`);
      }
    }).observe({ type: "layout-shift", buffered: false });
  };
  document.documentElement ? begin() : addEventListener("DOMContentLoaded", begin);
}

export async function collectPops(page) {
  if (!process.env.ATELIER_POPS || page.isClosed()) return;
  const found = await page.evaluate(() => [...(window.pops ?? [])]).catch(() => []);
  const from = process.argv[1].split(/[\\/]/).at(-1);
  if (found.length) await appendFile(process.env.ATELIER_POPS, found.map(([what, rest]) => JSON.stringify({ what, ...rest, from })).join("\n") + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = new Map();
  for (const line of (await readFile(process.argv[2], "utf8")).split("\n").filter(Boolean)) {
    const { what, count, act, extra, from } = JSON.parse(line);
    const had = all.get(what) ?? { count: 0, act, extra, from: new Set() };
    had.count += count;
    had.from.add(from.replace(/^test-|\.mjs$/g, ""));
    all.set(what, had);
  }
  for (const [what, { count, act, extra, from }] of [...all].sort((a, b) => b[1].count - a[1].count)) console.log(`${String(count).padStart(4)}  ${what}  ${extra ?? ""}  [${[...from].join(" ")}: ${act}]`);
  console.log(`${all.size} places`);
}
