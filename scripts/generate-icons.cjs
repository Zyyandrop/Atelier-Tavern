
const fs = require("node:fs");
const path = require("node:path");
const { deflateSync } = require("node:zlib");
const { app, BrowserWindow } = require("electron");

const root = path.resolve(__dirname, "..");
const res = "android/app/src/main/res";
const master = "resources/icon/at-icon-master.png";
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const densities = [
  ["mdpi", 48, 108], ["hdpi", 72, 162], ["xhdpi", 96, 216],
  ["xxhdpi", 144, 324], ["xxxhdpi", 192, 432],
];
const variants = [
  ["ic_launcher.png", "rounded"], ["ic_launcher_round.png", "round"],
  ["ic_launcher_paper.png", "adaptive"], ["ic_launcher_foreground.png", "clear"],
  ["ic_launcher_monochrome.png", "mono"],
];
const splashDirs = fs.readdirSync(path.join(root, res))
  .filter(name => name.startsWith("drawable") && fs.existsSync(path.join(root, res, name, "splash.png")));

function getPng(url) {
  return fs.readFileSync(path.join(root, url));
}

function packIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const directory = entries.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry[0] = entry[1] = size === 256 ? 0 : size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...directory, ...entries.map(entry => entry.data)]);
}

function pngChunk(type, data) {
  const name = Buffer.from(type, "ascii");
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([name, data])) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length);
  name.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4);
  return chunk;
}

function packRgbPng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = 1 + width * 3;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    rows[row] = 1; // PNG Sub filter
    for (let x = 0; x < width; x += 1) {
      const pixel = (y * width + x) * 4;
      for (let ch = 0; ch < 3; ch += 1) {
        rows[row + 1 + x * 3 + ch] = rgba[pixel + ch] - (x ? rgba[pixel + ch - 4] : 0);
      }
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function setupRenderer(masterUrl) {
  const art = new Image();
  art.src = masterUrl;
  await art.decode();
  const n = art.width;
  if (n !== art.height || n < 1024) throw new Error("The icon master must be a square of at least 1024 px.");

  function canvas(w, h, opaque = false) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { alpha: !opaque });
    ctx.imageSmoothingQuality = "high";
    return [c, ctx];
  }
  const [stamp, stampCtx] = canvas(n, n);
  const [mono, monoCtx] = canvas(n, n);
  stampCtx.drawImage(art, 0, 0);
  const pigment = stampCtx.getImageData(0, 0, n, n);
  const silhouette = monoCtx.createImageData(n, n);
  const queue = new Uint32Array(n * n);
  const mask = new Uint8Array(n * n);
  for (let i = 0; i < mask.length; i += 1) {
    const position = i * 4;
    const r = pigment.data[position], g = pigment.data[position + 1], b = pigment.data[position + 2];
    const separation = Math.min(r - g, (r - b) * 0.7);
    mask[i] = Math.round(Math.max(0, Math.min(1, (separation - 33) / 19)) * 255);
  }

  function flood(seeds, canVisit, mark) {
    let head = 0, tail = 0;
    function visit(pixel) {
      if (!canVisit(pixel)) return;
      mark(pixel);
      queue[tail++] = pixel;
    }
    for (const seed of seeds) visit(seed);
    while (head < tail) {
      const pixel = queue[head++];
      const column = pixel % n;
      if (column > 0) visit(pixel - 1);
      if (column < n - 1) visit(pixel + 1);
      if (pixel >= n) visit(pixel - n);
      if (pixel < (n - 1) * n) visit(pixel + n);
    }
    return tail;
  }

  // Use the largest connected ochre area so darker background fibers
  // don't enlarge the measured bounds of the adaptive icon.
  const regions = new Uint32Array(n * n);
  let region = 0, badgeRegion = 0, badgeArea = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] < 128 || regions[i]) continue;
    region += 1;
    const size = flood([i], pixel => mask[pixel] >= 128 && !regions[pixel], pixel => { regions[pixel] = region; });
    if (size > badgeArea) {
      badgeArea = size;
      badgeRegion = region;
    }
  }
  if (!badgeRegion) throw new Error("Could not locate the ochre badge.");
  let farthest = 0;
  let left = n, right = 0, top = n, bottom = 0;
  for (let i = 0; i < mask.length; i += 1) {
    const px = i % n, py = Math.floor(i / n);
    const isBadge = regions[i] === badgeRegion;
    if (isBadge) {
      left = Math.min(left, px); right = Math.max(right, px);
      top = Math.min(top, py); bottom = Math.max(bottom, py);
      farthest = Math.max(farthest, Math.hypot(px + 0.5 - n / 2, py + 0.5 - n / 2));
    }
    const touchesBadge = mask[i] < 128 && (
      (px > 0 && regions[i - 1] === badgeRegion) ||
      (px < n - 1 && regions[i + 1] === badgeRegion) ||
      regions[i - n] === badgeRegion || regions[i + n] === badgeRegion
    );
    silhouette.data[i * 4 + 3] = isBadge || touchesBadge ? mask[i] : 0;
  }

  // The colored splash keeps the cream thread inside the patch.
  // Only the Android monochrome layer punches the pale paw out.
  const outside = new Uint8Array(n * n);
  const edges = [];
  for (let i = 0; i < n; i += 1) {
    edges.push(i, (n - 1) * n + i, i * n, i * n + n - 1);
  }
  flood(edges, pixel => !outside[pixel] && silhouette.data[pixel * 4 + 3] < 128, pixel => { outside[pixel] = 1; });
  for (let i = 0; i < outside.length; i += 1) {
    pigment.data[i * 4 + 3] = outside[i] ? silhouette.data[i * 4 + 3] : 255;
  }
  stampCtx.putImageData(pigment, 0, 0);
  monoCtx.putImageData(silhouette, 0, 0);
  const sealWidth = Math.max(right - left + 1, bottom - top + 1);
  if (sealWidth < n * 0.45 || sealWidth > n * 0.74) throw new Error("The master must contain one centered ochre badge.");
  const adaptiveScale = Math.min(1, (32 / 108) * n / farthest);

  function render(width, height, style) {
    const opaque = ["square", "adaptive", "splash"].includes(style);
    const [image, ctx] = canvas(width, height, opaque);
    if (style === "clear") return image;
    if (style === "splash" || style === "splash-mark") {
      if (opaque) {
        ctx.fillStyle = "#F4F1EA";
        ctx.fillRect(0, 0, width, height);
      }
      const target = Math.min(width, height) * (opaque ? 0.28 : 0.54);
      const scale = target / sealWidth;
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      ctx.drawImage(stamp, width / 2 - cx * scale, height / 2 - cy * scale, n * scale, n * scale);
      return image;
    }
    if (style === "rounded" || style === "round") {
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, width * (style === "round" ? 0.5 : 0.22));
      ctx.clip();
    }
    if (style === "adaptive" || style === "mono") {
      const size = width * adaptiveScale;
      const shift = (width - size) / 2;
      if (style === "adaptive") {
        // The outer bleed sits beyond the launcher's visible 72/108 area.
        ctx.drawImage(art, 0, 0, width, height);
      }
      ctx.drawImage(style === "mono" ? mono : art, shift, shift, size, size);
    } else {
      ctx.drawImage(art, 0, 0, width, height);
    }
    return image;
  }

  window.renderIcon = (width, height, style) => render(width, height, style).toDataURL("image/png").split(",")[1];
  window.renderOpaquePixels = (size) => {
    const image = render(size, size, "square");
    const { data } = image.getContext("2d").getImageData(0, 0, size, size);
    const chunks = [];
    for (let i = 0; i < data.length; i += 32768) {
      chunks.push(String.fromCharCode(...data.subarray(i, i + 32768)));
    }
    return btoa(chunks.join(""));
  };
  window.renderSheet = (items) => {
    const columns = 5, cellWidth = 210, cellHeight = 142, gutter = 18, header = 60;
    const [sheet, ctx] = canvas(columns * cellWidth + gutter * 2, header + Math.ceil(items.length / columns) * cellHeight + gutter, true);
    ctx.fillStyle = "#E8E0D3";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.fillStyle = "#29231F";
    ctx.font = "600 21px system-ui";
    ctx.fillText("Atelier Tavern · App icon checks", gutter, 29);
    ctx.font = "12px system-ui";
    ctx.fillText("Light and dark surfaces. Sizes below 96 px shown at actual pixels. Larger assets scaled to fit.", gutter, 49);

    items.forEach(({ width, height, style, label, mask }, i) => {
      const x = gutter + (i % columns) * cellWidth;
      const y = header + Math.floor(i / columns) * cellHeight;
      const source = render(width, height, style);
      for (let side = 0; side < 2; side += 1) {
        const cardX = x + side * 101;
        ctx.fillStyle = side ? "#282521" : "#FBF9F4";
        ctx.fillRect(cardX, y, 99, 108);
        const ratio = Math.min(1, 92 / Math.max(width, height));
        const w = width * ratio, h = height * ratio;
        const centerX = cardX + 49.5, centerY = y + 54;
        ctx.save();
        if (mask) {
          const s = 82;
          const radii = mask === "circle" ? s / 2 : mask === "teardrop" ? [s / 2, s / 2, 0, s / 2] : s * 0.23;
          ctx.beginPath();
          ctx.roundRect(centerX - s / 2, centerY - s / 2, s, s, radii);
          ctx.clip();
          if (mask === "theme") {
            ctx.fillStyle = side ? "#674838" : "#F2D1BD";
            ctx.fillRect(centerX - s / 2, centerY - s / 2, s, s);
            const [tinted, tint] = canvas(width, height);
            tint.drawImage(source, 0, 0);
            tint.globalCompositeOperation = "source-in";
            tint.fillStyle = side ? "#FFE2CB" : "#653721";
            tint.fillRect(0, 0, width, height);
            ctx.drawImage(tinted, centerX - s * 0.75, centerY - s * 0.75, s * 1.5, s * 1.5);
          } else {
            // Android draws a 108 dp layer behind a 72 dp visible mask.
            ctx.drawImage(source, centerX - s * 0.75, centerY - s * 0.75, s * 1.5, s * 1.5);
          }
        } else {
          ctx.drawImage(source, centerX - w / 2, centerY - h / 2, w, h);
        }
        ctx.restore();
      }
      ctx.fillStyle = "#29231F";
      ctx.font = "12px system-ui";
      ctx.fillText(label, x + 3, y + 125, 196);
    });
    return sheet.toDataURL("image/png").split(",")[1];
  };
  return { size: n, sealRatio: sealWidth / n, safeDiameter: 216 * farthest * adaptiveScale / n };
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  try {
    await win.loadURL("data:text/html,<!doctype html><title>Atelier icon renderer</title>");
    const source = "data:image/png;base64," + getPng(master).toString("base64");
    const geometry = await win.webContents.executeJavaScript("(" + setupRenderer + ")(" + JSON.stringify(source) + ")");
    const render = async (width, height, style) => Buffer.from(await win.webContents.executeJavaScript(
      "window.renderIcon(" + JSON.stringify(width) + "," + JSON.stringify(height) + "," + JSON.stringify(style) + ")"
    ), "base64");
    const inventory = [[master, geometry.size + " × " + geometry.size]];
    const cells = [];

    function write(file, data) {
      const absolute = path.join(root, file);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, data);
    }
    async function output(file, width, height, style, label) {
      const data = file === "build/icon-ios.png"
        ? packRgbPng(width, height, Buffer.from(await win.webContents.executeJavaScript(
          "window.renderOpaquePixels(" + JSON.stringify(width) + ")"
        ), "base64"))
        : await render(width, height, style);
      write(file, data);
      inventory.push([file, width + " × " + height]);
      if (label) cells.push({ width, height, style, label });
    }

    const frames = [];
    for (const size of icoSizes) {
      frames.push({ size, data: await render(size, size, "rounded") });
      cells.push({ width: size, height: size, style: "rounded", label: "Windows ICO · " + size });
    }
    write("build/icon.ico", packIco(frames));
    inventory.push(["build/icon.ico", icoSizes.map(n => n + " × " + n).join(", ")]);
    await output("build/icon.png", 512, 512, "rounded", "Windows window · 512");
    await output("build/icon-ios.png", 1024, 1024, "square", "iOS RGB · 1024");
    await output("public/favicon.png", 48, 48, "rounded", "Web favicon · 48");

    for (const [density, legacy, adaptive] of densities) {
      for (const [file, style] of variants) {
        const size = style === "rounded" || style === "round" ? legacy : adaptive;
        await output(res + "/mipmap-" + density + "/" + file, size, size, style,
          "Android " + density + " " + style + " · " + size);
      }
    }
    for (const dir of splashDirs) {
      const file = res + "/" + dir + "/splash.png";
      const png = getPng(file);
      const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
      await output(file, width, height, "splash", (dir === "drawable" ? "Default splash" : dir.replace("drawable-", "Splash ")) + " · " + width + "×" + height);
    }
    await output(res + "/drawable-nodpi/atelier_splash_mark.png", 432, 432, "splash-mark", "Android system splash · 432");
    for (const mask of ["circle", "rounded", "teardrop", "theme"]) {
      cells.push({ width: 432, height: 432, style: mask === "theme" ? "mono" : "adaptive",
        mask, label: "Launcher " + mask + " mask" });
    }
    const compare = await win.webContents.executeJavaScript("window.renderSheet(" + JSON.stringify(cells) + ")");
    write("ui-shots/icons/contact-sheet.png", Buffer.from(compare, "base64"));
    fs.writeFileSync(path.join(root, "ui-shots/icons/generated-files.md"),
      "# 图标和启动图文件\n\n| 路径 | 像素尺寸 |\n| --- | --- |\n" +
      inventory.map(([file, dimensions]) => "| " + file + " | " + dimensions + " |").join("\n") + "\n");
    console.log("Generated " + (inventory.length - 1) + " files. Master and adaptive bounds:", geometry);
  } finally {
    win.destroy();
  }
}).then(() => app.exit(0), error => {
  console.error(error);
  app.exit(1);
});
