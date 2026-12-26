// Runs in the page of a browser with a graphics card. See render.mjs.
import { CLEAN, DEVELOP, FULL, PARTS, TEXELS, TRACE } from "./shader.js";
import { ORDER, THINGS } from "./objects.js";
import { between, moments } from "./morph.js";

const canvas = document.createElement("canvas");
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
gl.getExtension("EXT_color_buffer_float");
gl.getExtension("EXT_float_blend");

function program(source) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, FULL], [gl.FRAGMENT_SHADER, source]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    at[name] = gl.getUniformLocation(p, name);
  }
  return { p, at };
}
const trace = program(TRACE), clean = program(CLEAN), develop = program(DEVELOP);
gl.bindVertexArray(gl.createVertexArray());

const texture = (w, h) => {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
};
const target = (textures) => {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  return f;
};
let size = "", light, color, shape, sums, ping, pong, onPing, onPong;
function sized(w, h) {
  if (size === `${w} ${h}`) return;
  size = `${w} ${h}`;
  for (const t of [light, color, shape, ping, pong]) if (t) gl.deleteTexture(t);
  [light, color, shape, ping, pong] = Array.from({ length: 5 }, () => texture(w, h));
  sums = target([light, color, shape]); onPing = target([ping]); onPong = target([pong]);
}
const partsAt = texture(TEXELS, PARTS), data = new Float32Array(TEXELS * PARTS * 4);

/// How far an edge goes at a height, as in the shader.
function edge(k, v) {
  const t = Math.min(1, Math.max(0, v)) * 4, i = Math.min(3, Math.floor(t)), f = t - i, b = k[i], c = k[i + 1];
  const a = i > 0 ? k[i - 1] : 2 * b - c, d = i < 3 ? k[i + 2] : 2 * c - b, m = (c - a) / 2, n = (d - b) / 2;
  return b + f * (m + f * (3 * (c - b) - 2 * m - n + f * (2 * (b - c) + m + n)));
}
function upload(cards) {
  cards.forEach((c, i) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k <= 24; k++) { lo = Math.min(lo, edge(c.left, k / 24)); hi = Math.max(hi, edge(c.right, k / 24)); }
    const far = c.bend * Math.max(lo * lo, hi * hi), th = c.thick + 0.02, seed = c.seed ?? i;
    data.set([
      ...c.at, c.thick, ...c.q, ...c.left.slice(0, 4), c.left[4], ...c.right.slice(0, 3), c.right[3], c.right[4], c.h, c.round,
      c.bend, c.hole[0], c.hole[1], c.hole[2], c.hole[3], ...(c.faces ?? [c.face, c.face, 0]), ...(c.backs ?? [c.back, c.back, 0]), c.gold,
      lo - 0.02, -0.02, Math.min(0, far) - th, seed, hi + 0.02, c.h + 0.02, Math.max(0, far) + th, 0,
    ], i * TEXELS * 4);
  });
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, partsAt);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEXELS, PARTS, gl.RGBA, gl.FLOAT, data);
}

export const VIEW = { aim: [-1.1, 5.25, 0], rise: 7.5, far: 46, half: 8.35 };

/**
 * One picture. `scene(share)` gives cards and light at a share of the shutter.
 * crop: [x, y, w, h] of a whole picture of `full` pixels, y from the top.
 */
async function picture({ scene, day = 0, full, crop: part, count = 64, blur = 5, force = 3, expose = 1, hide = 0, lamp = 640, real = 0, wear = 0 }) {
  const crop = part ?? [0, 0, ...full], [x, y, w, h] = crop;
  sized(w, h);
  canvas.width = w; canvas.height = h;
  gl.viewport(0, 0, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sums);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(trace.p);
  const { aim, rise, far, half } = VIEW, up = (rise * Math.PI) / 180, u = trace.at;
  gl.uniform4f(u.uCrop, x, full[1] - y - h, ...full);
  gl.uniform3f(u.uAim, ...aim);
  gl.uniform3f(u.uEye, aim[0], aim[1] + far * Math.sin(up), far * Math.cos(up));
  gl.uniform1f(u.uHalf, half); gl.uniform1f(u.uDay, day); gl.uniform1f(u.uLamp, lamp); gl.uniform1i(u.uHide, hide); gl.uniform1f(u.uReal, real); gl.uniform1f(u.uWear, wear);
  gl.uniform1i(u.uParts, 0);
  const fence = async () => {
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    while (gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 1));
    gl.deleteSync(s);
  };
  let still = false;
  for (let i = 0; i < count; i++) {
    // The shutter opens and closes softly.
    const r = (i + 0.5) / count, soft = r < 0.5 ? Math.sqrt(r / 2) : 1 - Math.sqrt((1 - r) / 2);
    if (!still) { const now = scene(soft); upload(now.cards); gl.uniform4f(u.uCore, ...now.light.at, now.light.r); still = Boolean(now.still); }
    gl.uniform1ui(u.uSeed, (i + 1) * 7919);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (i % 8 === 7) await fence();
  }
  gl.disable(gl.BLEND);
  const bind = (unit, t, at) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, unit); };
  let from = light;
  gl.useProgram(clean.p);
  for (let k = 0; k < blur; k++) {
    const [to, on] = from === ping ? [pong, onPong] : [ping, onPing];
    gl.bindFramebuffer(gl.FRAMEBUFFER, on);
    bind(1, from, clean.at.uLight); bind(2, color, clean.at.uColor); bind(3, shape, clean.at.uShape);
    gl.uniform1f(clean.at.uCount, count); gl.uniform1f(clean.at.uStep, 1 << k); gl.uniform1f(clean.at.uFirst, k ? 0 : 1); gl.uniform1f(clean.at.uForce, force);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    from = to;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(develop.p);
  bind(1, from, develop.at.uLight); bind(2, color, develop.at.uColor);
  gl.uniform1f(develop.at.uCount, count); gl.uniform1f(develop.at.uExpose, expose); gl.uniform1f(develop.at.uRaw, blur ? 0 : 1); gl.uniform1f(develop.at.uReal, real);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  await fence();
  const flat = new OffscreenCanvas(w, h);
  flat.getContext("2d").drawImage(canvas, 0, 0);
  return flat;
}

const still = (name) => () => ({ ...THINGS[name], still: true });
const bytes = async (blob) => {
  const all = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < all.length; i += 0x8000) text += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(text);
};
const encode = (c, quality) => c.convertToBlob(quality ? { type: "image/webp", quality } : { type: "image/png" }).then(bytes);

/// A film is a head (how many, how large, how many bytes each) and its pictures, one after the other.
async function reel(pictures, w, h) {
  const all = await Promise.all(pictures.map((p) => p.arrayBuffer())), head = new DataView(new ArrayBuffer(8 + 4 * all.length));
  head.setUint16(0, 1999, true); head.setUint16(2, all.length, true); head.setUint16(4, w, true); head.setUint16(6, h, true);
  all.forEach((a, i) => head.setUint32(8 + 4 * i, a.byteLength, true));
  return new Blob([head, ...all]);
}

window.look = {
  ORDER,
  still: async ({ name, quality, ...rest }) => encode(await picture({ scene: still(name), ...rest }), quality),
  film: async ({ a, b, frames, quality, ...rest }) => {
    const [, , w, h] = rest.crop, at = moments(THINGS[a], THINGS[b], `${a}-${b}`, frames), pictures = [];
    for (let i = 0; i < frames; i++) {
      // The shutter is open from the middle of one step to the middle of the next.
      const lo = (at[i] + at[Math.max(0, i - 1)]) / 2, hi = (at[i] + at[Math.min(frames - 1, i + 1)]) / 2;
      const scene = i === 0 ? still(a) : i === frames - 1 ? still(b) : (share) => between(THINGS[a], THINGS[b], lo + share * (hi - lo), `${a}-${b}`);
      pictures.push(await (await picture({ scene, ...rest })).convertToBlob({ type: "image/webp", quality }));
    }
    return bytes(await reel(pictures, w, h));
  },
  wall: async ({ things, days, ...rest }) => {
    const [, , w, h] = rest.crop ?? [0, 0, ...rest.full];
    const page = new OffscreenCanvas(w * days.length, h * things.length), g = page.getContext("2d");
    for (const [i, name] of things.entries()) for (const [k, day] of days.entries()) g.drawImage(await picture({ scene: still(name), ...rest, day }), k * w, i * h);
    return encode(page);
  },
  /** All moments of a change, small, on one sheet. */
  sheet: async ({ a, b, steps, columns = 6, ...rest }) => {
    const [, , w, h] = rest.crop ?? [0, 0, ...rest.full];
    const times = moments(THINGS[a], THINGS[b], `${a}-${b}`, steps), page = new OffscreenCanvas(w * columns, h * Math.ceil(steps / columns)), g = page.getContext("2d");
    for (const [i, t] of times.entries()) g.drawImage(await picture({ scene: () => ({ ...between(THINGS[a], THINGS[b], t, `${a}-${b}`), still: true }), ...rest }), (i % columns) * w, Math.floor(i / columns) * h);
    return encode(page);
  },
};
