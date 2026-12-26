/**
 * Nothing on a page comes or goes in one step. This watches the whole document: what React puts in opens up
 * and pushes the rest aside, what it takes out closes and lets the rest move up, what takes the place of
 * something else fades over it. Pages need to do nothing for it, and new ones have it at once.
 *
 * It keeps its hands off
 *   - what has a movement of its own: a CSS animation on the element, or a change of pages (transition.ts)
 *   - what stands inside of `data-flow="off"`
 *   - the place and height of things inside of `data-flow="fade"`: they only fade in. For areas that scroll
 *     by themselves, like the text of a chat. `data-flow="open"` inside of one is an island where all is as usual
 */
import { calm } from "./presence";

const OFF = 'svg, canvas, iframe, .prose, .stage, .backdrop, .sr-only, [data-flow="off"], [data-leaving]';
/** More than these at once are another list, and not a list that changes */
const MANY = 8;

/** What pushes others aside sets off softly: with the first step at full speed they would seem to jump */
const OPEN = "cubic-bezier(0.36, 0.08, 0.16, 1)";

type Frame = Record<string, string | number>;
interface Pace { out: string; in: string; move: number }

const pace = (): Pace => {
  const style = getComputedStyle(document.documentElement);
  const ms = parseFloat(style.getPropertyValue("--move"));
  return {
    out: style.getPropertyValue("--ease-out").trim() || "ease-out",
    in: style.getPropertyValue("--ease-leave").trim() || "cubic-bezier(0.4, 0, 0.2, 1)",
    move: Number.isFinite(ms) ? ms : 240,
  };
};
const px = (value: string) => parseFloat(value) || 0;
const isElement = (node: Node): node is HTMLElement => node instanceof HTMLElement;

/** In which direction a thing pushes the others away: down, to the side, or not at all. */
function axisOf(el: HTMLElement, style: CSSStyleDeclaration, parent: HTMLElement): "y" | "x" | null {
  if (style.position === "absolute" || style.position === "fixed" || style.display === "contents") return null;
  const box = getComputedStyle(parent);
  if (box.display.includes("flex")) {
    if (box.flexDirection.startsWith("column")) return "y";
    return box.flexWrap === "nowrap" && el.offsetWidth < parent.clientWidth * 0.6 ? "x" : null;
  }
  const inner = parent.clientWidth - px(box.paddingLeft) - px(box.paddingRight);
  if (box.display.includes("grid")) return el.offsetWidth >= inner * 0.9 ? "y" : null;
  return style.display.startsWith("inline") ? null : "y";
}

const SIDES = { y: ["Top", "Bottom"], x: ["Left", "Right"] } as const;

/** The thing as it stands, and as it is when it takes no room. */
function sizes(el: HTMLElement, style: CSSStyleDeclaration, axis: "y" | "x"): [Frame, Frame] {
  const [a, b] = SIDES[axis], size = axis === "y" ? "height" : "width", least = axis === "y" ? "minHeight" : "minWidth";
  const clip: Frame = axis === "y" ? { overflowY: "clip" } : { overflowX: "clip", whiteSpace: "nowrap" };
  const whole: Frame = { ...clip, [size]: `${axis === "y" ? el.offsetHeight : el.offsetWidth}px`, [least]: 0, boxSizing: "border-box" };
  const none: Frame = { ...clip, [size]: "0px", [least]: 0, boxSizing: "border-box" };
  for (const name of [`padding${a}`, `padding${b}`, `margin${a}`, `margin${b}`, `border${a}Width`, `border${b}Width`]) {
    whole[name] = style[name as "paddingTop"];
    none[name] = "0px";
  }
  return [whole, none];
}

/** The gap of a grid or flex box stays open around a thing without height. What follows takes it along. */
function closeGap(el: HTMLElement, parent: HTMLElement, axis: "y" | "x", options: KeyframeAnimationOptions, opening: boolean): void {
  const style = getComputedStyle(parent);
  if (!/flex|grid/.test(style.display) || parent.children.length < 2) return;
  const gap = px(axis === "y" ? style.rowGap : style.columnGap);
  if (!gap) return;
  const run = (target: Element, frames: [Frame, Frame], composite: CompositeOperation = "replace") =>
    target.animate((opening ? frames : [frames[1], frames[0]]) as Keyframe[], { ...options, fill: "none", composite });
  for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
    if (isElement(next)) run(next, [{ translate: axis === "y" ? `0 ${-gap}px` : `${-gap}px 0` }, { translate: "0 0" }], "add");
  }
  if (axis === "y") run(parent, [{ marginBottom: `${px(style.marginBottom) - gap}px` }, { marginBottom: style.marginBottom }]);
}

/** Boxes in which things stand in rows: when one comes or goes the others find new places. */
const inRows = (parent: HTMLElement) => {
  const { display, flexWrap } = getComputedStyle(parent);
  return display.includes("grid") || (display.includes("flex") && flexWrap !== "nowrap");
};
const placesIn = (parent: HTMLElement) => {
  const all = new Map<HTMLElement, [number, number]>();
  for (const el of [...parent.children].slice(0, 80)) if (isElement(el) && el.dataset.leaving === undefined) all.set(el, [el.offsetLeft, el.offsetTop]);
  return all;
};
/** Lets everything that has another place now go there from where it was. */
function resettle(parent: HTMLElement, before: Map<HTMLElement, [number, number]>, { move }: Pace): void {
  for (const [el, [x, y]] of placesIn(parent)) {
    const was = before.get(el);
    if (!was || (was[0] === x && was[1] === y) || !inSight(el)) continue;
    el.animate({ translate: [`${was[0] - x}px ${was[1] - y}px`, "0 0"] }, { duration: move * 1.3, easing: OPEN, composite: "add" });
  }
}

/** Where a panel comes from: the side on which its tab lies. */
function sideOf(parent: HTMLElement): number {
  if (parent.getAttribute("role") !== "tabpanel") return 0;
  const way = document.getElementById(parent.getAttribute("aria-labelledby") ?? "")?.closest<HTMLElement>("[role=tablist]")?.dataset.way;
  return way === "back" ? -1 : way === "on" ? 1 : 0;
}

const inSight = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.height > 4 && r.bottom > -40 && r.top < innerHeight + 40 && r.right > 0 && r.left < innerWidth;
};

function come(el: HTMLElement, parent: HTMLElement, { move, out }: Pace, plain: boolean, from = 0): void {
  const style = getComputedStyle(el);
  if (style.animationName !== "none" || style.visibility === "hidden" || !inSight(el) || el.getAnimations().length) return;
  const side = sideOf(parent);
  const axis = plain || side ? null : axisOf(el, style, parent);
  const tall = el.offsetHeight > innerHeight * 0.9;
  if (!axis || tall) {
    const way = side ? { translate: [`${side * 22}px 0`, "0 0"] } : axis === "x" || el.offsetWidth < 64 ? { scale: [0.86, 1] } : { translate: ["0 10px", "0 0"] };
    return void el.animate({ opacity: [0, 1], ...way }, { duration: move, easing: out });
  }
  const [whole, none] = sizes(el, style, axis);
  const far = axis === "y" ? el.offsetHeight : 0;
  const options = { duration: Math.min(380, move * 0.9 + Math.abs(far - from) * 0.35), easing: OPEN };
  const start = from ? { ...whole, height: `${from}px` } : none;
  el.animate([{ ...start, opacity: 0 }, { opacity: 1, offset: 0.7 }, whole] as Keyframe[], options);
  if (!from) closeGap(el, parent, axis, options, true);
}

const layOver = (el: HTMLElement, top: number, left: number, width: number, height: number) =>
  Object.assign(el.style, { position: "absolute", top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`, margin: "0", zIndex: "1", pointerEvents: "none" });

/** Puts what was taken out back for a moment, so that it can leave. */
function go(el: HTMLElement, parent: HTMLElement, before: Node | null, { move, in: easing }: Pace): void {
  el.dataset.leaving = "";
  el.inert = true;
  el.setAttribute("aria-hidden", "true");
  for (const named of [el, ...el.querySelectorAll("[id], [name]")]) { named.removeAttribute("id"); named.removeAttribute("name"); }
  parent.insertBefore(el, before && before.parentNode === parent ? before : null);
  const style = getComputedStyle(el);
  if (!inSight(el) || style.visibility === "hidden") return el.remove();
  const axis = axisOf(el, style, parent);
  const tall = el.offsetHeight > innerHeight * 0.9;
  const options: KeyframeAnimationOptions = { duration: axis && !tall ? Math.min(320, move * 0.8 + el.offsetHeight * 0.25) : move * 0.6, easing, fill: "forwards" };
  let leaving: Animation;
  if (!axis && inRows(parent) && ["static", "relative"].includes(style.position)) {
    const before = placesIn(parent), { offsetTop, offsetLeft, offsetWidth, offsetHeight } = el;
    layOver(el, offsetTop, offsetLeft, offsetWidth, offsetHeight);
    resettle(parent, before, pace());
    leaving = el.animate({ opacity: 0, scale: 0.9 }, options);
  } else if (axis && !tall) {
    const [whole, none] = sizes(el, style, axis);
    leaving = el.animate([whole, { opacity: 0, offset: 0.65 }, { ...none, opacity: 0 }] as Keyframe[], options);
    closeGap(el, parent, axis, options, false);
  } else {
    if (axis) return el.remove();
    leaving = el.animate({ opacity: 0, scale: 0.92 }, options);
  }
  const end = () => el.remove();
  leaving.finished.then(end, end);
}

/** Lays what was there over what comes in its place, and tells how high it was. */
function giveWay(el: HTMLElement, parent: HTMLElement, before: Node | null, { move }: Pace): number {
  el.dataset.leaving = "";
  el.inert = true;
  el.setAttribute("aria-hidden", "true");
  for (const named of [el, ...el.querySelectorAll("[id], [name]")]) { named.removeAttribute("id"); named.removeAttribute("name"); }
  parent.insertBefore(el, before && before.parentNode === parent ? before : null);
  const { offsetHeight, offsetWidth, offsetTop, offsetLeft } = el;
  const seen = inSight(el);
  const style = getComputedStyle(el);
  if (!seen || !["static", "relative"].includes(style.position) || offsetHeight > innerHeight * 1.5) { el.remove(); return seen ? offsetHeight : 0; }
  layOver(el, offsetTop, offsetLeft, offsetWidth, offsetHeight);
  const side = sideOf(parent);
  const leaving = el.animate({ opacity: 0, ...(side ? { translate: `${side * -14}px 0` } : {}) }, { duration: move * 0.5, easing: "ease-in", fill: "forwards" });
  const end = () => el.remove();
  leaving.finished.then(end, end);
  return offsetHeight;
}

/** Pictures arrive when they have been loaded, which is no moment to jump out. */
function pictures(node: HTMLElement): void {
  for (const img of node.localName === "img" ? [node as HTMLImageElement] : node.querySelectorAll("img")) {
    if (img.closest(OFF)) continue;
    const show = () => void (img.isConnected && img.animate({ opacity: [0, 1] }, { duration: 260, easing: "ease-out" }));
    if (img.complete && img.naturalWidth) { if (img === node) show(); } else img.addEventListener("load", show, { once: true });
  }
}

/** Whole numbers of `list` that are one place: what goes and what comes right there. */
const samePlace = (gone: MutationRecord, el: HTMLElement) =>
  gone.nextSibling === el || gone.previousSibling === el || gone.nextSibling === el.nextSibling || gone.previousSibling === el.previousSibling;

export function keepFlowing(): () => void {
  const root = document.documentElement;
  const since = performance.now();
  // At the start the scenery comes up out of the dark instead of standing there at once: styles/base.css
  root.dataset.fresh = "";
  const known = window.setTimeout(() => delete root.dataset.fresh, 2400);
  const watch = new MutationObserver((records) => {
    if (document.hidden || calm()) return;
    for (const { addedNodes } of records) for (const node of addedNodes) if (isElement(node)) pictures(node);
    if (root.dataset.move || performance.now() - since < 900) return;
    const parents = new Map<HTMLElement, MutationRecord[]>();
    for (const record of records) {
      const parent = record.target;
      if (isElement(parent) && parent !== document.body && parent.isConnected && !parent.closest(OFF)) {
        parents.set(parent, [...(parents.get(parent) ?? []), record]);
      }
    }
    if (!parents.size) return;
    const added = new Set<Node>(), removed = new Set<Node>();
    for (const list of parents.values()) for (const record of list) {
      for (const node of record.addedNodes) if (node.isConnected) added.add(node);
      for (const node of record.removedNodes) if (!node.isConnected) removed.add(node);
    }
    const speed = pace();
    const wanted = (node: Node): node is HTMLElement => isElement(node) && !node.matches(OFF) && !node.matches("dialog, .popover, .toast, input[type=file], option, script, style, link");
    for (const [parent, list] of parents) {
      const quiet = parent.closest<HTMLElement>("[data-flow]")?.dataset.flow === "fade";
      const comes = [...new Set(list.flatMap((record) => [...record.addedNodes]))].filter((node) => added.has(node) && node.parentNode === parent).filter(wanted);
      const goes = list.flatMap((record) => [...record.removedNodes].filter((node) => removed.has(node)).filter(wanted).map((node) => ({ node, record })));
      // The same things in another order: whoever sorts moves them
      const plain = quiet || comes.length > MANY;
      const heights = new Map<HTMLElement, number>();
      if (!quiet && goes.length <= MANY) {
        for (const { node, record } of goes) {
          const heir = comes.find((el) => !heights.has(el) && samePlace(record, el));
          if (heir) heights.set(heir, giveWay(node, parent, record.nextSibling, speed));
          else if (comes.length <= MANY) go(node, parent, record.nextSibling, speed);
        }
      }
      if (!plain && comes.length && inRows(parent) && parent.children.length > comes.length && !comes.some((el) => axisOf(el, getComputedStyle(el), parent))) {
        const shown = comes.map((el) => el.style.display);
        comes.forEach((el) => (el.style.display = "none"));
        const before = placesIn(parent);
        comes.forEach((el, i) => (el.style.display = shown[i]));
        comes.forEach((el) => before.delete(el));
        resettle(parent, before, speed);
      }
      for (const el of comes) come(el, parent, speed, plain, heights.get(el));
    }
    // What was put back and taken out again here is no news
    watch.takeRecords();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  return () => {
    watch.disconnect();
    clearTimeout(known);
  };
}
