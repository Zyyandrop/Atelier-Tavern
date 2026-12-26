// One picture, or a strip of a movement.
//   node scripts/ui/shot.mjs out.png look=1999 theme=dark mode=full size=phone do="await tap('对话')"
//   node scripts/ui/shot.mjs strip.png … strip=0,60,120,200,300,450 do="…the change to film…"
// In `do`: page, tap(text or selector), wait(ms), state("s.section"), until("!s.stream"),
// call("sessions", "openSession", "s-fox"): any function that a module of src/state exports
import { openAtelier, offline } from "./kit.mjs";

const [out, ...args] = process.argv.slice(2);
const opt = Object.fromEntries(args.map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]));
const { page, state, until, call, errors, close } = await openAtelier({ ...opt, seed: opt.seed !== "0", titles: Boolean(opt.titles) });
await offline(page);
const wait = (ms) => page.waitForTimeout(ms);
const tap = async (what) => {
  const target = /[.#[>]/.test(what) ? page.locator(what) : page.getByRole("button", { name: what }).or(page.getByRole("tab", { name: what })).or(page.getByText(what, { exact: true }));
  await target.filter({ visible: true }).first().click();
};
const run = (code) => code && new (Object.getPrototypeOf(async () => {}).constructor)("page", "tap", "wait", "state", "until", "call", code)(page, tap, wait, state, until, call);
try {
  await run(opt.before);
  if (opt.strip) {
    const { filmStrip } = await import("./strip.mjs");
    await filmStrip(page, out, opt.strip.split(",").map(Number), () => run(opt.do));
  } else {
    await run(opt.do);
    await wait(Number(opt.settle ?? 700));
    await page.screenshot({ path: out });
  }
} finally {
  if (errors.length) console.log("ERRORS\n" + [...new Set(errors)].join("\n").slice(0, 4000));
  await close();
}
