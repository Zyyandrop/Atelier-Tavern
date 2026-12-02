import os from "node:os";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { proxyRoute } from "./routes/proxy";
import { mediaRoute } from "./routes/media";
import { discoverRoute } from "./routes/discover";
import { openrouterRoute } from "./routes/openrouter";
import { aiHelperRoute } from "./routes/ai-helper";

const app = new Hono();

app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "x-api-key",
      "x-openrouter-key",
      "anthropic-version",
      "anthropic-beta",
    ],
    exposeHeaders: [
      "X-Atelier-Filename",
      "X-Atelier-Cover-Url",
      "X-Atelier-Cache",
      "X-Atelier-Cache-Guard",
    ],
  })
);

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    service: "atelier-tavern-bff",
    time: new Date().toISOString(),
  })
);

app.route("/api/proxy", proxyRoute);
app.route("/api/openrouter", openrouterRoute);
app.route("/api/media", mediaRoute);
app.route("/api/discover", discoverRoute);
app.route("/api/ai-helper", aiHelperRoute);

function getLanIps(): string[] {
  const ifaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === "IPv4" && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
}

const PORT = Number(process.env.API_PORT) || 3847;
const WEB_PORT = Number(process.env.WEB_PORT) || 5173;

serve({ fetch: app.fetch, hostname: "0.0.0.0", port: PORT }, () => {
  const lanIps = getLanIps();
  console.log("");
  console.log("  Atelier Tavern BFF 已启动");
  console.log(`  ├─ 本机 API:   http://127.0.0.1:${PORT}/api/health`);
  console.log(`  ├─ 本机页面:   http://127.0.0.1:${WEB_PORT}`);
  if (lanIps.length > 0) {
    lanIps.forEach((ip) => {
      console.log(`  └─ 局域网访问: http://${ip}:${WEB_PORT}  (手机/平板同一 Wi-Fi 直连)`);
    });
  } else {
    console.log("  └─ 局域网访问: 未检测到非回环 IPv4 网卡");
  }
  console.log("");
});
