// Draws the fine things of the 1999 look as small vector files: the fibres of paper,
// the engine-turned lines on the stub of a ticket, tooled corners of leather, worn ink.
// Run it after a change: node scripts/look-1999/engraving.mjs
import { writeFileSync } from "node:fs";

const OUT = new URL("../../src/looks/1999/media/", import.meta.url);
const n = (x) => String(Math.round(x * 100) / 100);
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const save = (name, text) => { writeFileSync(new URL(name, OUT), text); console.log(name, text.length); };

let seed = 1999;
const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + (b - a) * chance();

// Hairs in the pulp: dark ones and some that shine
const hair = () => {
  const x = between(6, 314), y = between(6, 234), turn = between(0, Math.PI), long = between(3, 10), bend = between(-3, 3);
  const dx = Math.cos(turn) * long, dy = Math.sin(turn) * long;
  return `M${n(x)} ${n(y)}q${n(dx / 2 - (dy / long) * bend)} ${n(dy / 2 + (dx / long) * bend)} ${n(dx)} ${n(dy)}`;
};
const hairs = (count) => Array.from({ length: count }, hair).join("");
save("fibres.svg", svg(320, 240,
  `<g fill="none" stroke-linecap="round"><path stroke="#6f4d26" stroke-opacity=".26" stroke-width=".35" d="${hairs(30)}"/>` +
  `<path stroke="#a8462a" stroke-opacity=".26" stroke-width=".4" d="${hairs(4)}"/><path stroke="#fffdf4" stroke-opacity=".6" stroke-width=".4" d="${hairs(24)}"/></g>`));


// Engine turning: one wave drawn at many heights, crossed by its double
const wave = (middle, height, from, half) => {
  let d = `M${n(middle)} ${n(from)}`;
  for (let y = from, side = 1; y < 72; y += half, side = -side) {
    const top = n(middle + (4 / 3) * height * side);
    d += `C${top} ${n(y + half * 0.364)} ${top} ${n(y + half * 0.636)} ${n(middle)} ${n(y + half)}`;
  }
  return d;
};
const net = (ink, opacity) => {
  let d = "";
  for (let i = -8; i <= 8; i++) d += wave(36, (i / 8) * 34, 0, 36);
  for (let i = -5; i <= 5; i++) d += wave(36, (i / 5) * 15, 0, 18);
  return svg(72, 72, `<path fill="none" stroke="${ink}" stroke-opacity="${opacity}" stroke-width=".4" d="${d}"/>`);
};
save("turned-lit.svg", net("#fff3dc", ".34"));
save("turned-ink.svg", net("#9c4522", ".4"));
save("turned-green.svg", net("#24523f", ".42"));

// One corner, four times: plain leather, turned over the edge of the pad, with one blind line along its cut
const edge = "M63 0Q38 22 32 32Q22 38 0 63";
const corner = `<path d="${edge}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="7"/><path d="${edge}V0Z" fill="url(#l)"/>` +
  `<path d="M50 0Q30 18 25 25Q18 30 0 50" fill="none" stroke="#24150a" stroke-width="2" stroke-opacity=".7"/><path d="M52 0Q31.4 19.4 26.4 26.4Q19.4 31.4 0 52" fill="none" stroke="#c79a6c" stroke-width=".9" stroke-opacity=".55"/>` +
  `<path d="M0 63V.7H63" fill="none" stroke="#b98a5e" stroke-opacity=".5" stroke-width="1.4"/>`;
save("corners.svg", svg(160, 160,
  `<defs><linearGradient id="l" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="36" y2="36"><stop stop-color="#6d4a30"/><stop offset="1" stop-color="#3d2817"/></linearGradient><g id="c">${corner}</g></defs>` +
  `<use href="#c"/><use href="#c" transform="matrix(-1 0 0 1 160 0)"/><use href="#c" transform="matrix(1 0 0 -1 0 160)"/><use href="#c" transform="matrix(-1 0 0 -1 160 160)"/>`));

// The postmark on what was sent last: two rings, the bridge for a date, and the lines that cancel a stamp
const ripple = (y) => { let d = `M60 ${y}`; for (let i = 0; i < 5; i++) d += `q5.5 ${i % 2 ? 5 : -5} 11 0`; return d; };
const ticks = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2, inner = i % 7 ? 23.4 : 21.6; return Math.abs(Math.sin(a)) < 0.3 ? "" : `M${n(32 + Math.cos(a) * inner)} ${n(32 + Math.sin(a) * inner)}L${n(32 + Math.cos(a) * 26)} ${n(32 + Math.sin(a) * 26)}`; }).join("");
save("postmark.svg", svg(118, 64,
  `<g fill="none" stroke="#3a3226" stroke-linecap="round"><path stroke-width="1.6" stroke-dasharray="52 2 70 3" d="M32 3.6A28.4 28.4 0 1 1 31.9 3.6Z"/><path stroke-width=".8" stroke-dasharray="40 3 26 2" d="M32 12.4A19.6 19.6 0 1 1 31.9 12.4Z"/>` +
  `<path stroke-width="1.1" d="${ticks}"/><path stroke-width="1" d="M8 25.5H56M8 38.5H56"/><path stroke-width="1.3" stroke-opacity=".8" d="${[14, 24, 34, 44].map(ripple).join("")}"/></g>`));

// Where a stamp did not take
save("worn.svg", svg(180, 120,
  `<filter id="f" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".22 .3" numOctaves="3" seed="11"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -6 4.75"/></filter><rect width="180" height="120" filter="url(#f)"/>`));

// What the wax of the send button leaves on a slip: a ring that did not take everywhere, and a star
save("wax-mark.svg", svg(40, 40,
  `<g fill="none" stroke="#a84a24" stroke-linecap="round"><path stroke-width="1.5" stroke-opacity=".42" stroke-dasharray="31 3 22 2 40 6" d="M20 3.4A16.6 16.4 0 1 1 19.9 3.4Z"/>` +
  `<path stroke-width=".6" stroke-opacity=".5" stroke-dasharray="26 4 33 3" d="M20 6.8A13.2 13.2 0 1 1 19.9 6.8Z"/></g><path fill="#a84a24" fill-opacity=".45" d="M20 11Q20.8 19.2 29 20Q20.8 20.8 20 29Q19.2 20.8 11 20Q19.2 19.2 20 11Z"/>`));
