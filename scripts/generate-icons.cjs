const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow } = require("electron");

const ROOT = path.resolve(__dirname, "..");
const SVG_PATH = path.join(ROOT, "public", "favicon.svg");
const BUILD_DIR = path.join(ROOT, "build");
fs.mkdirSync(BUILD_DIR, { recursive: true });

function packIco(pngEntries) {
  // pngEntries: Array<{ size: number, data: Buffer }>
  const count = pngEntries.length;
  const headerSize = 6;
  const entrySize = 16;
  let offset = headerSize + count * entrySize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const dirBuffers = [];
  const dataBuffers = [];
  for (const { size, data } of pngEntries) {
    const dir = Buffer.alloc(entrySize);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2); // palette
    dir.writeUInt8(0, 3); // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(data.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(data);
    offset += data.length;
  }
  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

async function renderSvgToPng(win, svgText, size, opaqueBg) {
  const b64 = await win.webContents.executeJavaScript(`
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = ${size};
        c.height = ${size};
        const ctx = c.getContext('2d');
        ${opaqueBg ? `ctx.fillStyle = '#14161D'; ctx.fillRect(0, 0, ${size}, ${size});` : `ctx.clearRect(0, 0, ${size}, ${size});`}
        ctx.drawImage(img, 0, 0, ${size}, ${size});
        resolve(c.toDataURL('image/png').split(',')[1]);
      };
      img.onerror = (e) => reject(String(e));
      img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svgText, "utf-8").toString("base64"))};
    });
  `);
  return Buffer.from(b64, "base64");
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    const svgRaw = fs.readFileSync(SVG_PATH, "utf-8");
    const svgIos = svgRaw
      .replace(/rx="224"/g, 'rx="0"')
      .replace(/rx="200"/g, 'rx="0"');

    const win = new BrowserWindow({
      show: false,
      width: 1024,
      height: 1024,
      webPreferences: { offscreen: true },
    });
    await win.loadURL("data:text/html,<!doctype html><html><body></body></html>");

    const png512 = await renderSvgToPng(win, svgRaw, 512, false);
    fs.writeFileSync(path.join(BUILD_DIR, "icon.png"), png512);

    const pngIos = await renderSvgToPng(win, svgIos, 1024, true);
    fs.writeFileSync(path.join(BUILD_DIR, "icon-ios.png"), pngIos);

    const icoSizes = [16, 32, 48, 64, 128, 256];
    const icoEntries = [];
    for (const s of icoSizes) {
      const data = await renderSvgToPng(win, svgRaw, s, false);
      icoEntries.push({ size: s, data });
    }
    fs.writeFileSync(path.join(BUILD_DIR, "icon.ico"), packIco(icoEntries));

    console.log("Generated build/icon.png, build/icon-ios.png, build/icon.ico successfully.");
    win.destroy();
    app.exit(0);
  } catch (err) {
    console.error("Icon generation failed:", err);
    app.exit(1);
  }
});
