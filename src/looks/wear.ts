/**
 * What makes the flat things of 1999 real: light from the side in the tooth of the paper (--raked), and what years of
 * use leave on desk and paper (--worn-desk, --worn-desk-tall, --worn-paper, and --worn-stock for dark card). They are
 * made anew for every place of the two sliders (1999/patina.ts): more wear is more marks, not a stronger picture of the same ones. A device that can't
 * do that gets the pictures drawn beforehand (scripts/look-1999/wear.mjs), as strong as the sliders say.
 * Without them the variables are empty. Words stand on all of it: wear is a detail one finds, not one that calls.
 */
import type { ThemeMode, UiStyle } from "../types/models";
import { patina, type Sheet } from "./1999/patina";

const FILES = import.meta.glob<string>(["./1999/media/worn-*.webp", "./1999/media/raked.webp", "./1999/media/desk-*.webp"], { eager: true, query: "?url", import: "default" });
const NAMES = ["--raked", "--worn-desk", "--worn-desk-tall", "--worn-paper", "--worn-stock"] as const;
type Name = (typeof NAMES)[number];
type Size = readonly [number, number];

const nothing = (w: number, h: number) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'/%3E")`;
/** A picture as strong as asked. Where a browser can't do that, it is there as it is. */
const faded = (src: string, [w, h]: Size, share: number): string => {
  const mix = `-webkit-cross-fade(${nothing(w, h)}, url("${src}"), ${Math.round(share * 100)}%)`;
  return share < 1 && CSS.supports("background-image", mix) ? mix : `url("${src}")`;
};

const loaded = new Map<string, Promise<unknown>>();
const load = (src: string) => loaded.get(src) ?? loaded.set(src, Object.assign(new Image(), { src }).decode().catch(() => undefined)).get(src)!;
let turn = 0;
let shown = new Map<Name, { key: string; src: string }>();

/** Puts light from the side and the traces of use on the root element, each from 0 to 1; 0 takes them away. */
export async function wearDown(look: UiStyle, theme: ThemeMode, light: number, amount: number): Promise<void> {
  const { style } = document.documentElement, mine = ++turn;
  const wanted: Array<[Name, Sheet, string, Size, number, string?]> = look !== "1999" ? [] : [
    ["--raked", "tooth", "raked", [720, 720], light],
    ["--worn-desk", "desk", `worn-desk-wide-${theme}`, [1440, 900], amount, `desk-wide-${theme}`],
    ["--worn-desk-tall", "desk", `worn-desk-tall-${theme}`, [720, 1560], amount, `desk-tall-${theme}`],
    ["--worn-paper", "paper", "worn-paper", [520, 760], amount],
    ["--worn-stock", "paper", "worn-paper", [520, 760], amount],
  ];
  const file = (name: string) => FILES[`./1999/media/${name}.webp`];
  const made = new Map<Name, { key: string; src: string; css: string }>();
  const thrown: string[] = [];
  for (const [name, sheet, ready, size, share, under] of wanted) {
    if (share <= 0) continue;
    // Only the tooth of the paper asks how low the lamp is. To paper it says how white it is inside
    const shine = sheet === "tooth" ? light : name === "--worn-stock" && theme === "dark" ? 0.22 : 1;
    const key = `${name} ${share} ${shine} ${sheet === "desk" ? theme : ""}`, same = shown.get(name);
    if (same?.key === key) { made.set(name, { ...same, css: `url("${same.src}")` }); continue; }
    const src = await patina({ sheet, size, wear: amount, light: shine, theme, under: under && file(under) }).catch(() => undefined);
    if (src) thrown.push(src);
    if (mine !== turn) return thrown.forEach((one) => URL.revokeObjectURL(one));
    made.set(name, src ? { key, src, css: `url("${src}")` } : { key: "", src: file(ready), css: faded(file(ready), size, share) });
  }
  // Known to the browser before it is asked for, or the surfaces would blink
  await Promise.all([...made.values()].map(({ src }) => load(src)));
  if (mine !== turn) return thrown.forEach((one) => URL.revokeObjectURL(one));
  const before = shown;
  shown = new Map([...made].filter(([, { key }]) => key).map(([name, { key, src }]) => [name, { key, src }]));
  for (const name of NAMES) {
    const it = made.get(name);
    if (it) style.setProperty(name, it.css);
    else style.removeProperty(name);
  }
  // Those that are not seen any more, once the new ones have been painted
  const kept = new Set([...shown.values()].map(({ src }) => src));
  window.setTimeout(() => before.forEach(({ src }) => { if (!kept.has(src)) { URL.revokeObjectURL(src); loaded.delete(src); } }), 1000);
}
