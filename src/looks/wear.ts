/**
 * What makes the flat things of 1999 real: light from the side in the tooth of the paper (--raked), and what years of
 * use leave on desk and paper (--worn-desk, --worn-desk-tall, --worn-paper). The pictures are drawn beforehand
 * (scripts/look-1999/wear.mjs); here they are only made as strong as the two sliders in the settings say.
 * Without them the variables are empty. Words stand on all of it: wear is a detail one finds, not one that calls.
 */
import type { ThemeMode, UiStyle } from "../types/models";

const FILES = import.meta.glob<string>(["./1999/media/worn-*.webp", "./1999/media/raked.webp"], { eager: true, query: "?url", import: "default" });
const NAMES = ["--raked", "--worn-desk", "--worn-desk-tall", "--worn-paper"] as const;
type Name = (typeof NAMES)[number];

const nothing = (w: number, h: number) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'/%3E")`;
/** A picture as strong as asked. Where a browser can't do that, it is there as it is. */
const faded = (src: string, [w, h]: readonly [number, number], share: number): string => {
  const mix = `-webkit-cross-fade(${nothing(w, h)}, url("${src}"), ${Math.round(share * 100)}%)`;
  return share < 1 && CSS.supports("background-image", mix) ? mix : `url("${src}")`;
};

const loaded = new Map<string, Promise<unknown>>();
const load = (src: string) => loaded.get(src) ?? loaded.set(src, Object.assign(new Image(), { src }).decode().catch(() => undefined)).get(src)!;
let turn = 0;

/** Puts light from the side and the traces of use on the root element, each from 0 to 1; 0 takes them away. */
export async function wearDown(look: UiStyle, theme: ThemeMode, light: number, amount: number): Promise<void> {
  const { style } = document.documentElement, mine = ++turn;
  const wanted: Array<[Name, string, readonly [number, number], number]> = look !== "1999" ? [] : [
    ["--raked", "raked", [720, 720], light],
    ["--worn-desk", `worn-desk-wide-${theme}`, [1440, 900], amount],
    ["--worn-desk-tall", `worn-desk-tall-${theme}`, [720, 1560], amount],
    ["--worn-paper", "worn-paper", [520, 760], amount],
  ];
  const made = new Map(wanted.filter(([, , , share]) => share > 0).map(([name, file, size, share]) => [name, { src: FILES[`./1999/media/${file}.webp`], size, share }]));
  // Known to the browser before it is asked for, or the surfaces would blink
  await Promise.all([...made.values()].map(({ src }) => load(src)));
  if (mine !== turn) return;
  for (const name of NAMES) {
    const it = made.get(name);
    if (it) style.setProperty(name, faded(it.src, it.size, it.share));
    else style.removeProperty(name);
  }
}
