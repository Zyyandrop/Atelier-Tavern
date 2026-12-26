import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { app, BrowserWindow, Menu, nativeTheme, net, shell } from "electron";
import { serve } from "@hono/node-server";
import { createAtelierApp } from "../server/app";

const PREFERRED_PORTS = [38471, 38472, 38473, 0];
const IS_SMOKE_TEST = process.env.ATELIER_SMOKE_TEST === "1";

let mainWindow: BrowserWindow | null = null;
let serverHandle: ReturnType<typeof serve> | null = null;

function isLocalOrLanHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]") {
      return true;
    }
    if (h.startsWith("192.168.") || h.startsWith("10.")) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
  } catch {
    return false;
  }
}

function installSystemProxyFetch(): void {
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    // Keep localhost / LAN Ollama & local servers direct without proxy overhead
    if (!urlStr || !/^https?:\/\//i.test(urlStr) || isLocalOrLanHost(urlStr)) {
      return originalFetch(input, init);
    }

    try {
      // Electron net.fetch automatically obeys Windows/macOS system proxy (Clash, v2rayN, VPN, PAC)
      if (typeof input === "string" || input instanceof URL) {
        return (await net.fetch(urlStr, init as Parameters<typeof net.fetch>[1])) as unknown as Response;
      }
      const mergedInit: RequestInit = {
        method: init?.method || input.method,
        headers: init?.headers || input.headers,
        body: init?.body,
        signal: init?.signal || input.signal,
        redirect: init?.redirect || input.redirect,
      };
      return (await net.fetch(
        urlStr,
        mergedInit as Parameters<typeof net.fetch>[1]
      )) as unknown as Response;
    } catch (err) {
      // Fallback to Node fetch if net.fetch rejects a non-standard option
      const msg = err instanceof Error ? err.message : String(err);
      if (/AbortError|aborted/i.test(msg)) throw err;
      return originalFetch(input, init);
    }
  }) as typeof fetch;
}

function resolveDistDir(): string {
  const candidates = [
    path.join(app.getAppPath(), "dist"),
    path.resolve(__dirname, "..", "dist"),
    path.resolve(process.cwd(), "dist"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) {
      return dir;
    }
  }
  return candidates[0];
}

function resolveIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), "build", "icon.png"),
    path.join(process.resourcesPath || "", "build", "icon.png"),
    path.resolve(__dirname, "..", "build", "icon.png"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return undefined;
}

function tryListen(honoApp: ReturnType<typeof createAtelierApp>, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = serve(
      {
        fetch: honoApp.fetch,
        hostname: "127.0.0.1",
        port,
      },
      (info) => {
        serverHandle = server;
        resolve(info.port);
      }
    );
    (server as unknown as http.Server).once("error", (err) => {
      reject(err);
    });
  });
}

async function startEmbeddedServer(): Promise<number> {
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  process.env.ATELIER_DATA_DIR = dataDir;

  const staticDir = resolveDistDir();
  const honoApp = createAtelierApp({ staticDir });

  let lastErr: unknown = null;
  for (const port of PREFERRED_PORTS) {
    try {
      return await tryListen(honoApp, port);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Unable to bind local Atelier Tavern server port");
}

/** The colour of the page's upper edge at the last visit, so that the window opens in it. */
const colorFile = () => path.join(app.getPath("userData"), "window-color.txt");

function readWindowColor(): string {
  try {
    const color = fs.readFileSync(colorFile(), "utf8").trim();
    return /^#[0-9a-f]{6}$/i.test(color) ? color : "#F4F1EA";
  } catch {
    return "#F4F1EA";
  }
}

/** A light or a dark title bar, whichever goes with the page. */
function applyWindowColor(color: string): void {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  nativeTheme.themeSource = 0.299 * r + 0.587 * g + 0.114 * b < 128 ? "dark" : "light";
  mainWindow?.setBackgroundColor(color);
}

async function createMainWindow(port: number): Promise<void> {
  const origin = `http://127.0.0.1:${port}`;
  const iconPath = resolveIconPath();
  const windowColor = readWindowColor();
  applyWindowColor(windowColor);

  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 420,
    minHeight: 640,
    title: "Atelier Tavern",
    backgroundColor: windowColor,
    autoHideMenuBar: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow = win;
  Menu.setApplicationMenu(null);

  // The page puts the colour of its look into <meta name="theme-color">.
  win.webContents.on("did-change-theme-color", (_event, color) => {
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return;
    applyWindowColor(color);
    fs.writeFile(colorFile(), color, () => {});
  });

  // Route all external links (Chub.ai, WyvernChat, AI Studio, OpenRouter, GitHub) to system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(origin)) {
      void shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(origin)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  win.once("ready-to-show", () => {
    if (!IS_SMOKE_TEST) {
      win.show();
    }
  });

  win.on("closed", () => {
    mainWindow = null;
  });

  await win.loadURL(origin);

  if (IS_SMOKE_TEST) {
    try {
      const healthRes = await fetch(`${origin}/api/health`);
      const healthJson = (await healthRes.json()) as { ok?: boolean; service?: string };
      // Allow React a brief moment to mount
      await new Promise((r) => setTimeout(r, 800));
      const rootCount = await win.webContents.executeJavaScript(
        `document.getElementById("root")?.children.length ?? 0`
      );
      if (healthJson.ok && Number(rootCount) > 0) {
        console.log(`SMOKE_TEST_OK port=${port} rootChildren=${rootCount}`);
        app.exit(0);
      } else {
        console.error(`SMOKE_TEST_FAIL health=${JSON.stringify(healthJson)} rootCount=${rootCount}`);
        app.exit(1);
      }
    } catch (err) {
      console.error("SMOKE_TEST_ERR", err);
      app.exit(1);
    }
  }
}

const gotSingleInstanceLock = IS_SMOKE_TEST ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      installSystemProxyFetch();
      const port = await startEmbeddedServer();
      await createMainWindow(port);
    } catch (err) {
      console.error("Failed to launch Atelier Tavern desktop:", err);
      app.exit(1);
    }
  });

  app.on("window-all-closed", () => {
    if (serverHandle) {
      try {
        (serverHandle as unknown as http.Server).close();
      } catch {
        // ignore
      }
    }
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
