// All interface tests: npm run test:ui [-- name …]
// Starts what is missing: the dev server, the API server and the model that costs nothing.
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = fileURLToPath(new URL("../..", import.meta.url));
const only = process.argv.slice(2);
const TOGETHER = Number(process.env.ATELIER_UI_JOBS) || 3;

const answers = (url) => fetch(url).then(() => true, () => false);
const started = [];
async function need(url, args, env = {}) {
  if (await answers(url)) return;
  started.push(spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: "ignore" }));
  for (let i = 0; i < 120; i++) {
    if (await answers(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`nothing answers at ${url}`);
}

const web = process.env.ATELIER_UI_URL || "http://127.0.0.1:5180";
let failed = 0;
try {
  await Promise.all([
    need("http://127.0.0.1:3847/api/health", ["--import", "tsx", "server/index.ts"]),
    need("http://127.0.0.1:3899/v1/models", ["scripts/ui/fake-model.mjs"]),
    need(web, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", new URL(web).port, "--strictPort"], { ATELIER_QUIET: "1" }),
  ]);
  const tests = (await readdir(here)).filter((f) => /^test-.+\.mjs$/.test(f) && (!only.length || only.some((n) => f.includes(n))));
  const next = async () => {
    for (let test; (test = tests.shift()); ) {
      const begun = Date.now();
      const child = spawn(process.execPath, [here + test], { cwd: root, env: { ...process.env, ATELIER_UI_URL: web } });
      let said = "";
      child.stdout.on("data", (d) => (said += d));
      child.stderr.on("data", (d) => (said += d));
      const code = await new Promise((resolve) => child.on("close", resolve));
      if (code) failed++;
      console.log(`${code ? "FAIL" : "ok  "} ${test} ${((Date.now() - begun) / 1000).toFixed(1)} s${code ? `\n${said}` : ""}`);
    }
  };
  await Promise.all(Array.from({ length: TOGETHER }, next));
} finally {
  started.forEach((child) => child.kill());
}
process.exit(failed ? 1 : 0);
