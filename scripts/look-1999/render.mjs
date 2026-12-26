// Draws the things of the 1999 look. Needs Edge or Chrome and a graphics card.
//   node scripts/look-1999/render.mjs look out.png thing=chat day=0 count=128
//   node scripts/look-1999/render.mjs sheet out.png a=chat b=discover steps=12
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = fileURLToPath(new URL("./trace/", import.meta.url));
//   node scripts/look-1999/render.mjs final     what is always there
//   node scripts/look-1999/render.mjs real      the same with real light and wear, for the two sliders of the settings
const media = fileURLToPath(new URL("../../src/looks/1999/media/", import.meta.url));
const [what, out, ...args] = process.argv.slice(2);
const opt = Object.fromEntries(args.map((a) => a.split("=")));
const num = (name, other) => (opt[name] === undefined ? other : Number(opt[name]));

const server = createServer(async (req, res) => {
  const name = req.url.slice(1);
  if (!name) return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><script type="module" src="/page.js"></script>');
  if (!/^[a-z]+\.js$/.test(name)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile(here + name));
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));
const browser = await chromium.launch({
  channel: process.env.ATELIER_BROWSER || "msedge",
  args: ["--use-angle=vulkan", "--use-vulkan=native", "--enable-features=Vulkan", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
page.on("console", (m) => console.log(m.text()));
const broken = new Promise((_, fail) => page.on("pageerror", fail));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await Promise.race([page.waitForFunction(() => window.look, null, { timeout: 50_000 }), broken]);
  const call = (name, options) => page.evaluate(([n, o]) => window.look[n](o), [name, options]).then((s) => Buffer.from(s, "base64"));
  const scale = num("scale", 2), full = [480 * scale, 180 * scale], begun = Date.now();
  const crop = opt.crop?.split(",").map((x) => Math.round(Number(x) * scale));
  const common = { full, crop, day: num("day", 0), count: num("count", 128), blur: num("blur", 5), force: num("force", 3), expose: num("expose", 1), lamp: num("lamp", undefined), real: num("real", 0), wear: num("wear", 0) };
  if (what === "look") await writeFile(out, await call("still", { ...common, name: opt.thing ?? "chat", quality: num("quality", undefined) }));
  // Everything that stands still on one sheet: four things, by night and by day
  if (what === "all") {
    const things = (opt.things ?? "chat,discover,studio,settings").split(","), days = (opt.days ?? "0,1").split(",").map(Number);
    await writeFile(out, await call("wall", { ...common, things, days }));
  }
  if (what === "sheet") {
    const steps = num("steps", 12);
    await writeFile(out, await call("sheet", { ...common, a: opt.a, b: opt.b, columns: num("columns", 4), steps }));
  }
  if (what === "film") {
    const film = await call("film", { ...common, a: opt.a, b: opt.b, frames: num("frames", 32), quality: num("quality", 0.7) });
    await writeFile(out, film);
    console.log(`${opt.a}-${opt.b}: ${Math.round(film.length / 1024)} KB`);
  }
  // Everything the app ships, into src/looks/1999/media: about 13 minutes
  if (what === "final") {
    const into = media;
    const order = ["chat", "discover", "studio", "settings"];
    for (const day of [0, 1]) for (const name of order) {
      await writeFile(`${into}${name}-${day ? "light" : "dark"}.webp`, await call("still", { ...common, crop: undefined, day, count: 320, name, quality: 0.9 }));
    }
    for (const day of [0, 1]) for (const [i, a] of order.entries()) for (const b of order.slice(i + 1)) {
      const film = await call("film", { ...common, crop: [110, 8, 240, 172].map((x) => x * scale), day, count: 56, a, b, frames: 28, quality: 0.7 });
      await writeFile(`${into}${a}-${b}-${day ? "light" : "dark"}.film`, film);
      console.log(a, b, day, Math.round(film.length / 1024), "KB", Math.round((Date.now() - begun) / 1000), "s");
    }
  }
  // The three other corners between "as new, lit for reading" and "used for years, one lamp". The app mixes them
  // as the sliders say. Films are only made for the last corner: a change is over before one sees a difference
  if (what === "real") {
    const into = opt.into ? `${opt.into}/` : media;
    const order = ["chat", "discover", "studio", "settings"];
    for (const day of [0, 1]) for (const name of order) for (const [end, real, wear] of [["lit", 1, 0], ["worn", 0, 1], ["real", 1, 1]]) {
      await writeFile(`${into}${name}-${day ? "light" : "dark"}-${end}.webp`, await call("still", { ...common, crop: undefined, day, count: 256, name, quality: 0.88, real, wear }));
    }
    console.log("stills", Math.round((Date.now() - begun) / 1000), "s");
    if (opt.films !== "0") for (const day of [0, 1]) for (const [i, a] of order.entries()) for (const b of order.slice(i + 1)) {
      const film = await call("film", { ...common, crop: [110, 8, 240, 172].map((x) => x * scale), day, count: 56, a, b, frames: 28, quality: 0.68, real: 1, wear: 1 });
      await writeFile(`${into}${a}-${b}-${day ? "light" : "dark"}-real.film`, film);
      console.log(a, b, day, Math.round(film.length / 1024), "KB", Math.round((Date.now() - begun) / 1000), "s");
    }
  }
  console.log(`${((Date.now() - begun) / 1000).toFixed(1)} s`);
} finally {
  await browser.close();
  server.close();
}
