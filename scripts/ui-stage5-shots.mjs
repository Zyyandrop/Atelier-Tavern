import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = path.resolve(process.env.ATELIER_UI_STAGE5_ROOT || ".");
const port = Number(process.env.ATELIER_UI_STAGE5_PORT || 5180);
const url = "http://127.0.0.1:" + port;
const output = path.resolve(process.env.ATELIER_UI_SHOTS_DIR || "ui-shots/phase5");
const filter = {
  minTokens: 400, minFirstMesLength: 60, requireFurryOnly: true, requireLorebookDefault: false,
  blockNsfw: false, blacklist: ["test-filter"], nsfwAvoidList: ["test-avoid"], chubApiKey: "",
};
const cards = ["海雾邮局", "石桥钟表铺", "林间寄宿簿", "北坡信号塔", "下弦摆渡站", "冬夜旅馆"].map((name, idx) => ({
  source: "chub", remoteId: "phase5/book-" + idx, name, author: "排版样例",
  tagline: "沿着堤岸的灯，找一封迟到的信。", description: "动物旅人走进镇上，打听一封寄往海边的信。",
  firstMesPreview: "夜色渐深，邮局还开着门。", tags: ["Anthro", "Furry", "剧情"],
  tokenCount: 6200, hasLorebook: true, lorebookCount: 9, firstMesLength: 820,
  coverUrl: url + "/__stage5_cover_" + idx + ".svg", isEnglishLikely: true,
  likes: 8, downloadFormat: "json", safetyReport: { nsfwFlag: idx === 1, passedBlacklist: true, passedQualityGate: true },
}));

function fixture(req, res, next) {
  if (req.url?.startsWith("/__stage5_cover_")) {
    const color = ["#9a583d", "#50605a", "#827250", "#777989"][Number(req.url.match(/\d+(?=\.svg)/)?.[0]) % 4];
    res.setHeader("Content-Type", "image/svg+xml");
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="' + color +
      '"/><circle cx="215" cy="115" r="52" fill="#ecdbc0"/><path d="M0 275 67 164l48 79 42-91 74 105 69-49v192H0" fill="#383c36"/><path d="M0 310q73-33 153 0t147 0v90H0" fill="#ba9c74"/><path d="M0 344q73-33 153 0t147 0" fill="none" stroke="#e2c7a0" stroke-width="2"/></svg>');
    return;
  }
  if (!req.url?.startsWith("/api/")) return next();
  const request = new URL(req.url, url);
  res.setHeader("Content-Type", "application/json");
  if (request.pathname === "/api/discover/filter-config") return res.end(JSON.stringify(filter));
  if (request.pathname === "/api/discover/search") {
    const currentPage = Number(request.searchParams.get("page") || 1);
    const items = currentPage === 2 ? [{ ...cards[0], remoteId: "phase5/book-next", name: "暮色灯塔" }] : cards;
    return res.end(JSON.stringify({
      items, currentPage, totalPages: 2, total: 7, filteredOutCount: 0, filterConfig: filter,
      sources: [{ source: "chub", label: "Chub.ai", ok: true, count: items.length }],
    }));
  }
  res.end("{}");
}

async function seed(page, theme) {
  await page.evaluate(async ({ theme, cards }) => {
    const { db } = await import("/src/db/database.ts");
    const until = Date.now() + 5000;
    let settings = await db.settings.get("singleton");
    while (!settings && Date.now() < until) {
      await new Promise(resolve => setTimeout(resolve, 50));
      settings = await db.settings.get("singleton");
    }
    if (!settings) throw new Error("Missing test settings");
    const now = Date.now();
    const cardId = "phase5-local", sessionId = "phase5-chat";
    const text = "海雾沿着石阶慢慢涌进来。邮差亮起最后一盏灯，把那封未拆开的信放在窗台上。";
    const avatar = await (await fetch("/__stage5_cover_3.svg")).blob();
    await db.transaction("rw", [db.settings, db.cards, db.sessions, db.messages, db.assets], async () => {
      await db.settings.update("singleton", { theme, contentRating: "18+_intense", smallModelConfig: { ...settings.smallModelConfig, enabled: false } });
      await db.assets.put({ id: "phase5-avatar", cardId, name: "封面", uri: "stage5.svg",
        kind: "portrait", mimeType: avatar.type, blob: avatar, createdAt: now });
      await db.cards.put({
        id: cardId, name: "狐狸邮差", cardKind: "character", avatarAssetId: "phase5-avatar", species: "狐", tagline: "停泊在海边的旧邮局",
        description: "她在渡口值夜班。", personality: "安静而耐心", scenario: "退潮的渡口",
        firstMes: text, alternateGreetings: [], mesExample: "", systemPrompt: "", postHistoryInstructions: "",
        responseFormat: "", freeModeRules: "", storylines: [], creatorNotes: "", creator: "排版样例",
        characterVersion: "1.0", tags: ["Furry"], spec: "chara_card_v3", assets: [], createdAt: now, updatedAt: now,
      });
      await db.sessions.put({
        id: sessionId, cardId, personaId: settings.activePersonaId, title: "海雾邮局",
        lastMessagePreview: text, variables: {},
        memory: { enabled: true, autoArchive: true, keepRecentCount: 12, batchSize: 10, archivedUpToSeq: 0,
          shortTermSteps: [{ seq: 1, summary: "邮差在暴雨前点亮渡口的信号灯。", createdAt: now }],
          chapters: [{ id: "phase5-chapter", fromSeq: 0, toSeq: 0, title: "第一封信", summary: "一封迟到的信终于送到邮局。", createdAt: now }],
          anchors: [
            { id: "phase5-anchor-1", category: "item_clue", fact: "未拆的信放在邮局窗台上。", pinned: true, createdAt: now },
            { id: "phase5-anchor-2", category: "promise_hook", fact: "狐狸答应退潮后再来取信。", pinned: false, createdAt: now },
          ], updatedAt: now },
        lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
        createdAt: now, updatedAt: now,
      });
      await db.messages.put({
        id: "phase5-message", sessionId, role: "assistant", seq: 0, activeSwipeIndex: 0, createdAt: now,
        swipes: [{ id: "phase5-text", content: text, createdAt: now }],
      });
    });
    localStorage.setItem("atelier_card_ai_audit_cache_v2", JSON.stringify(Object.fromEntries(cards.map(card => [
      card.source + ":" + card.remoteId,
      { verdict: "true_furry", score: 92, nameZh: card.name, taglineZh: card.tagline, tagsZh: card.tags, reasonZh: "测试卡", updatedAt: now },
    ]))));
  }, { theme, cards });
  await page.reload();
}

async function capture(browser, width, height, theme, manifest) {
  const mobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    deviceScaleFactor: 1, colorScheme: theme, reducedMotion: "reduce", locale: "zh-CN" });
  const dir = path.join(output, width + "x" + height, theme);
  await mkdir(dir, { recursive: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(7500);
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" }).filter({ visible: true }).first();
  const save = async name => {
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(dir, name + ".png");
    await page.screenshot({ path: file, animations: "disabled" });
    manifest.push({ file: path.relative(output, file).split(path.sep).join("/"),
      horizontalOverflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
  };
  const chat = () => page.locator("[data-chat-list-item]").filter({ hasText: "海雾邮局" }).click();
  const home = () => page.reload();
  try {
    await context.route("**/*", route => new URL(route.request().url()).origin === url
      || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
    await page.goto(url);
    await seed(page, theme);
    await button("工坊").click();
    const card = page.getByRole("heading", { name: "海雾邮局", exact: true });
    await card.waitFor();
    await page.locator('img[alt="海雾邮局"]').first().evaluate(img => img.decode());
    const redesigned = await page.locator(".library-card").count() > 0;
    if (redesigned) {
      const cover = page.locator(".library-cover").first();
      const bounds = await cover.boundingBox();
      assert.ok(Math.abs(bounds.width / bounds.height - 0.75) < 0.02);
      const tags = await page.locator(".library-card .card-label").evaluateAll(nodes =>
        nodes.map(node => ({ text: node.textContent, bg: getComputedStyle(node).backgroundColor }))
      );
      if (!await page.locator("[data-discover-card-labels]").count()) {
        assert.ok(tags.some(tag => tag.text.includes("纯兽 92%")));
      }
      assert.ok(tags.every(tag => tag.bg === "rgba(0, 0, 0, 0)"));
      assert.ok(await page.locator(".library-card .card-label-danger").count() > 0);
    }
    await save("01-discover-list");
    await card.click();
    await button("加入卡库").waitFor();
    const detailTags = page.locator("[data-discover-detail-labels]");
    if (await detailTags.count()) await detailTags.getByText("纯兽 92%", { exact: true }).waitFor();
    await save("02-discover-detail");
    if (redesigned) {
      await button("关闭").click();
      await page.locator("[data-pagination-bar]").getByRole("button", { name: "下一页" }).click();
      await page.getByRole("heading", { name: "暮色灯塔", exact: true }).waitFor();
    }
    await home();
    await button(/本地卡库/).click();
    await page.getByText("狐狸邮差", { exact: true }).filter({ visible: true }).first().waitFor();
    await save("03-local-library");
    await button(mobile ? "创作" : "创作站").click();
    await page.getByRole("heading", { name: /创作站/ }).first().waitFor();
    await button("立即开玩").waitFor();
    await save("04-creator");
    const studioMore = page.locator("[data-studio-more]");
    if (await studioMore.isVisible()) {
      await studioMore.click();
      await button(/发布.*导出/).waitFor();
      await save("04b-creator-more");
      for (const action of ["FurryBar → AT", "新建世界卡", "AI 润色与适配", "发布与导出", "角色卡系列"]) {
        await button(action).waitFor();
      }
      await studioMore.focus();
      await page.keyboard.press("Escape");
      assert.equal(await studioMore.evaluate(node => node.parentElement.open), false);
      await studioMore.click();
    }
    await page.locator("[data-open-fb-migrate-btn]").click();
    await page.locator("[data-fb-migrate-modal]").waitFor();
    if (redesigned) await page.getByRole("heading", { name: "从 FurryBar 迁移角色卡" }).waitFor();
    await save("05-migration");
    await home();
    await button(mobile ? "设置" : "全局设置与 API 节点").click();
    for (const [tab, file] of [
      [/API 与计费/, "06-settings-api"], ["阅读", "07-settings-reading"],
      [/鉴兽小模型与翻译|筛选与翻译/, "08-settings-filter"], [/本地备份与局域网|备份与局域网/, "09-settings-backup"],
    ]) {
      await button(tab).click();
      if (file === "08-settings-filter") await page.getByText(/最低 Token/).first().waitFor();
      await save(file);
    }
    await home();
    if (mobile) await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "拉群", exact: true }).click();
    else await page.locator("[data-chat-home-list] header button:has(svg.lucide-users)").click();
    await page.getByRole("heading", { name: /群聊/ }).last().waitFor();
    await save("10-group");
    await home();
    await chat();
    await page.locator("[data-chat-composer]").getByRole("button", { name: "模型", exact: true }).click();
    await page.locator("[data-model-picker-sheet]").waitFor();
    await save("11-model-picker");
    await home();
    await chat();
    if (mobile) await page.locator("[data-chat-composer]").getByRole("button", { name: "上下文预览", exact: true }).click();
    const workspace = page.getByText("设定与引擎工作台", { exact: true }).filter({ visible: true }).first();
    await workspace.waitFor();
    await save("12-inspector");
    await page.locator('[data-inspector-tab="memory"]').filter({ visible: true }).first().click();
    await page.locator("[data-memory-panel]").filter({ visible: true }).first().waitFor();
    await page.getByText("未拆的信放在邮局窗台上。", { exact: true }).filter({ visible: true }).first().waitFor();
    await save("13-memory");
    if (redesigned) {
      await home();
      await page.evaluate(() => localStorage.setItem("atelier-ui-language", "en"));
      await home();
      await button("Studio").click();
      await page.locator("[data-studio-more]").click();
      await page.locator("[data-open-fb-migrate-btn]").click();
      await page.getByRole("heading", { name: "Import a card from FurryBar", exact: true }).waitFor();
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const server = await createServer({
  root,
  plugins: [{ name: "stage5-screenshot-fixtures", configureServer(instance) { instance.middlewares.use(fixture); } }],
  server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [root, realpathSync(path.join(root, "node_modules"))] } },
});
let browser;
const manifest = [];
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const [width, height] of [[390, 844], [1366, 820]]) {
    for (const theme of ["light", "dark"]) await capture(browser, width, height, theme, manifest);
  }
  await writeFile(path.join(output, "manifest.json"), JSON.stringify(manifest, null, 2));
  assert.ok(manifest.every(scene => !scene.horizontalOverflow));
  console.log("Captured " + manifest.length + " screenshots in " + output);
} finally {
  await browser?.close();
  await server.close();
}
