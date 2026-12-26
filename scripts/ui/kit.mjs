// Opens the app in a real browser with sample data, for looking at it and for tests.
// Needs the dev server (npm run dev:web) and, to get answers, the API server
// (npm run dev:api) and fake-model.mjs. Set ATELIER_UI_URL for another address.
import { chromium } from "playwright-core";
import { collectPops, watchPops } from "./pops.mjs";

export const SIZES = {
  phone: { width: 390, height: 844, phone: true },
  small: { width: 320, height: 640, phone: true },
  tablet: { width: 820, height: 1180, phone: true },
  laptop: { width: 1280, height: 800 },
  desktop: { width: 1600, height: 960 },
};

const URL_ = process.env.ATELIER_UI_URL || "http://127.0.0.1:5180";
const MODEL = process.env.ATELIER_FAKE_MODEL || "http://127.0.0.1:3899/v1";

/**
 * look: standard | premium_default | 1999 | 2077 (an experimental one brings its mode with it), theme: light | dark, mode: simple | full | dev,
 * size: a name from SIZES, seed: true (sample data) | false (first start).
 * titles: true shows the title card that some looks put before a chat.
 * Returns { page, browser, errors, state, until, call, close }. state("s.messages.length")
 * reads the store, until("!s.stream") waits for something in it.
 */
export async function openAtelier({
  look = "standard", theme = "light", mode = "full", size = "phone", language = "zh-CN",
  seed = true, reducedMotion = "no-preference", video, titles = false,
} = {}) {
  const { phone, ...viewport } = SIZES[size];
  const browser = await chromium.launch({ channel: process.env.ATELIER_BROWSER || "msedge" });
  const context = await browser.newContext({
    viewport, deviceScaleFactor: phone ? 2 : 1, hasTouch: Boolean(phone), isMobile: Boolean(phone), reducedMotion,
    ...(video ? { recordVideo: { dir: video, size: viewport } } : {}),
  });
  await context.addInitScript((lang) => localStorage.setItem("atelier-ui-language", lang), language);
  if (!titles) await context.addInitScript(() => sessionStorage.setItem("atelier-titles-shown", "all"));
  if (process.env.ATELIER_POPS) await context.addInitScript(watchPops);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => msg.type() === "error" && !/404|Failed to load resource/.test(msg.text()) && errors.push(msg.text()));
  const state = (read = "s") => page.evaluate(async (code) => {
    const { getState } = await import("/src/state/store.ts");
    return new Function("s", `return ${code}`)(getState());
  }, read);
  // page.waitForFunction does not wait for promises, so this asks again itself.
  const until = async (read, ms = 30_000) => {
    for (const end = Date.now() + ms; ;) {
      if (await state(read)) return;
      if (Date.now() > end) throw new Error(`still not after ${ms} ms: ${read}`);
      await page.waitForTimeout(50);
    }
  };
  await page.goto(URL_);
  const waitReady = () => until("s.ready");
  await waitReady();
  if (seed) {
    await page.evaluate(plantSamples, { look, theme, mode, model: MODEL });
    await page.reload();
    await waitReady();
  } else {
    await page.evaluate(async ({ look, theme, mode }) => {
      const { updateSettings } = await import("/src/state/data.ts");
      const { isExperimental } = await import("/src/modes/looks.ts");
      await updateSettings({ uiStyle: look, experimentalLooks: isExperimental(look), theme, uiMode: mode });
    }, { look, theme, mode });
  }
  await page.evaluate(() => document.fonts.ready);
  return {
    page, browser, errors, state, until,
    /** Calls what a module of src/state exports: call("sessions", "openSession", "s-fox") */
    call: (module, name, ...values) => page.evaluate(async ({ module, name, values }) => {
      await (await import(`/src/state/${module}.ts`))[name](...values);
    }, { module, name, values }),
    close: () => collectPops(page).then(() => context.close()).then(() => browser.close()),
  };
}

/** Runs in the page. */
async function plantSamples({ look, theme, mode, model }) {
  const { db } = await import("/src/db/database.ts");
  const { isExperimental } = await import("/src/modes/looks.ts");
  const now = Date.now();
  const minute = 60_000;
  const paint = (hue, ears) => new Promise((done) => {
    const c = Object.assign(document.createElement("canvas"), { width: 480, height: 640 });
    const g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, 640);
    sky.addColorStop(0, `hsl(${hue} 32% 24%)`); sky.addColorStop(0.7, `hsl(${hue + 20} 38% 52%)`); sky.addColorStop(1, `hsl(${hue + 30} 45% 70%)`);
    g.fillStyle = sky; g.fillRect(0, 0, 480, 640);
    g.fillStyle = `hsl(${hue + 40} 70% 82%)`; g.beginPath(); g.arc(340, 150, 54, 0, 7); g.fill();
    g.fillStyle = `hsl(${hue} 34% 15%)`;
    g.beginPath(); g.ellipse(230, 290, 92, 104, 0, 0, 7); g.fill();
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(230 + side * 88, 260);
      g.quadraticCurveTo(230 + side * (80 + ears), 130 - ears, 230 + side * 62, 110 - ears);
      g.quadraticCurveTo(230 + side * 20, 160, 230 + side * 14, 200); g.fill();
    }
    g.beginPath(); g.moveTo(60, 640); g.quadraticCurveTo(90, 390, 230, 380); g.quadraticCurveTo(380, 390, 420, 640); g.fill();
    c.toBlob(done, "image/jpeg", 0.86);
  });
  const card = (id, name, tagline, extra = {}) => ({
    id, name, cardKind: "character", species: "fox", gender: "any", tagline, description: `${name}：${tagline}\n总在黄昏后出现，说话很慢，记得每一个来过的人。`,
    personality: "安静，耐心，记性很好。", scenario: "一场迟迟不停的雨。", firstMes: "雨把渡口的灯晕开了一圈。\n\n“进来吧。今晚收不到信的人，都可以先喝一杯热茶。”",
    alternateGreetings: ["门没有锁。柜台上放着一封写着你名字的信。"], mesExample: "", systemPrompt: "", postHistoryInstructions: "", responseFormat: "", freeModeRules: "",
    storylines: [], creatorNotes: "建议搭配长回复。", creator: "样例", characterVersion: "1.2", tags: ["兽人", "剧情", "治愈"], spec: "chara_card_v3",
    assets: [], englishLosslessCn: false, createdAt: now - 9e8, updatedAt: now, avatarAssetId: `asset-${id}`, ...extra,
  });
  const story = (id, title, summary, firstMes, sortOrder) => ({ id, title, partition: "主线", sortOrder, summary, freeModeRules: "", firstMes, responseFormat: "", createdAt: now, updatedAt: now });
  const cards = [
    card("c-fox", "狐狸邮差", "一间靠海的旧邮局，值夜班", {
      storylines: [
        story("sl-1", "倒过来的灯塔", "一封没有落款的信。", "信封在你手里发潮。", 0),
        story("sl-2", "末班船", "雾灯号没有回来。", "铃声响了三下。", 1),
      ],
    }),
    card("c-bear", "钟表铺的熊", "石桥边，只修停过一次的表", { species: "bear", tags: ["兽人", "日常"] }),
    card("c-otter", "水獭领航员", "认得每一条暗流", { species: "otter", seriesName: "海雾镇", seriesOrder: 0 }),
    card("c-wolf", "守灯的老狼", "灯塔里住了三十年", { species: "wolf", seriesName: "海雾镇", seriesOrder: 1, tags: ["兽人", "悬疑"] }),
    card("w-town", "海雾镇", "一座地图上没有的港口", { cardKind: "world", species: undefined, tags: ["世界观"] }),
  ];
  const paintings = await Promise.all([paint(18, 40), paint(210, 4), paint(170, 0), paint(250, 30), paint(195, 60)]);
  const message = (sessionId, seq, role, content, extra = {}) => ({
    id: `${sessionId}-m${seq}`, sessionId, role, seq, activeSwipeIndex: 0, createdAt: now - (30 - seq) * 4 * minute, ...extra,
    swipes: [{
      id: `${sessionId}-w${seq}`, content, createdAt: now - (30 - seq) * 4 * minute,
      ...(role === "assistant" ? {
        thinking: "先接住对方的动作，再把线索往前推一步。",
        usage: { promptTokens: 4210 + seq * 180, cachedTokens: 3600, cacheWriteTokens: 0, completionTokens: 312, costUsd: 0.0042, isEstimatedCost: true, model: "fake-large", inputTokens: 4210 + seq * 180, cacheCreationTokens: 0, cacheReadTokens: 3600, outputTokens: 312 },
      } : {}),
    }],
  });
  const talk = [
    ["assistant", "雨把渡口的灯晕开了一圈。狐狸邮差从门里探出头，把挂着门铃的绳子往旁边拨了拨。\n\n“进来吧。今晚收不到信的人，都可以先喝一杯热茶。”"],
    ["user", "*我把伞靠在门边*，“我在找一封寄给已经搬走的人的信。”"],
    ["assistant", "她用袖口擦掉窗台的水珠，把一叠信翻过来。那枚蓝色邮戳已经模糊，只剩一条短短的波浪线。\n\n“雾灯号。它末班船的铃声，**你听见了吗**？”\n\n> 每个星期五的最后一班，都被同样的笔迹划掉了。"],
    ["user", "我没有回答，先去看墙上旧的渡船时刻表。"],
    ["assistant", "时刻表的木框被海风吹得有些变形。你顺着日期读下去，每个星期五的最后一班，都被同样的笔迹划掉了。\n\n---\n\n邮差把灯挪近一点。“等等，这张纸后头还有东西。”\n\n<details><summary>状态</summary>时间：亥时三刻 · 地点：渡口邮局 · 好感：+1</details>\n\n**选项 1**: 扶住相框，示意她把后面的纸抽出来\n**选项 2**: 问她是谁划掉了这些班次\n**选项 3**: 回到窗边，数一数港口的灯"],
  ];
  const session = (id, cardId, title, ageMinutes, extra = {}) => ({
    id, cardId, personaId: "", title, lastMessagePreview: "邮差把灯挪近一点。“等等，这张纸后头还有东西。”", variables: { 好感: "3", 地点: "渡口邮局" },
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} }, createdAt: now - 9e7, updatedAt: now - ageMinutes * minute, ...extra,
  });
  const persona = (await db.personas.toArray())[0];
  const sessions = [
    session("s-fox", "c-fox", "狐狸邮差 · 倒过来的灯塔", 3, {
      activeStorylineId: "sl-1", storyDirection: "慢慢查明是谁划掉了末班船。",
      memory: {
        enabled: true, autoArchive: true, keepRecentCount: 12, batchSize: 10, archivedUpToSeq: 0,
        shortTermSteps: [{ seq: 3, summary: "邮差提到雾灯号的末班船", createdAt: now }, { seq: 5, summary: "时刻表后面藏着一张纸", createdAt: now }],
        chapters: [{ id: "ch1", fromSeq: 0, toSeq: 9, title: "雨夜进门", summary: "旅人冒雨进了渡口邮局，说要找一封寄给搬走的人的信。邮差递上热茶。", relationshipDelta: "初识，略有好感", createdAt: now }],
        anchors: [
          { id: "a1", category: "item_clue", fact: "蓝色邮戳只剩一条波浪线", sourceSeq: 3, pinned: true, createdAt: now },
          { id: "a2", category: "promise_hook", fact: "答应替邮差听一次末班船的铃声", sourceSeq: 4, pinned: false, createdAt: now },
        ], updatedAt: now,
      },
      checkpoints: [],
    }),
    session("s-group", "w-town", "海雾镇夜谈", 95, { isGroup: true, memberCardIds: ["c-otter", "c-wolf"], worldCardIds: ["w-town"], lastMessagePreview: "老狼往炉子里添了一块柴。" }),
    session("s-bear", "c-bear", "钟表铺的熊", 60 * 26, { lastMessagePreview: "“它停在三点十七分。你确定要让它走吗？”" }),
    session("s-fox2", "c-fox", "狐狸邮差（分支）", 60 * 24 * 6, { branchLabel: "分支", forkedFromSessionId: "s-fox" }),
  ].map((s) => ({ ...s, personaId: persona.id }));
  const lore = (id, cardId, title, content, extra = {}) => ({
    id, cardId, title, content, mode: "keyword", keys: [title], useRegex: false, caseSensitive: false, scanDepth: 4, order: 100, position: "after_char", depth: 4, role: "system", sticky: 0, cooldown: 0, enabled: true, updatedAt: now, ...extra,
  });
  const regex = (id, scriptName, findRegex, replaceString, extra = {}) => ({
    id, scriptName, findRegex, replaceString, trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null, cardId: null, order: 0, updatedAt: now, ...extra,
  });
  const presets = await db.apiPresets.toArray();
  const settings = await db.settings.get("singleton");
  await db.transaction("rw", db.tables, async () => {
    await db.assets.bulkPut(cards.map((c, i) => ({ id: c.avatarAssetId, cardId: c.id, uri: "", kind: "icon", name: "avatar.jpg", mimeType: "image/jpeg", blob: paintings[i], createdAt: now })));
    await db.cards.bulkPut(cards);
    await db.sessions.bulkPut(sessions);
    await db.messages.bulkPut([
      ...talk.map(([role, text], i) => message("s-fox", i + 1, role, text)),
      message("s-group", 1, "assistant", "老狼往炉子里添了一块柴，火光照亮他缺了一角的耳朵。\n\n“今晚的雾不对劲。”", { speakerCardId: "c-wolf", speakerName: "守灯的老狼" }),
      message("s-group", 2, "user", "“哪里不对劲？”"),
      message("s-group", 3, "assistant", "水獭把湿漉漉的海图摊在桌上。“它往外退，不往里走。”", { speakerCardId: "c-otter", speakerName: "水獭领航员" }),
      message("s-bear", 1, "assistant", "“它停在三点十七分。你确定要让它走吗？”"),
      ...talk.slice(0, 3).map(([role, text], i) => message("s-fox2", i + 1, role, text)),
    ]);
    await db.lorebooks.bulkPut([
      lore("l1", "c-fox", "雾灯号", "每周五末班的渡船，三十年前没有回来。船铃是铜的，缺了一个口。"),
      lore("l2", "c-fox", "渡口邮局", "海雾镇唯一的邮局，亥时后只收无名信。", { mode: "constant", order: 10 }),
      lore("l3", "w-town", "海雾", "雾往外退的夜里，不要出港。"),
      lore("l4", null, "文风", "多写声音和气味，少写解释。", { mode: "constant", enabled: false }),
    ]);
    await db.regexScripts.bulkPut([
      regex("r1", "引号上色", "/“([^”]*)”/g", '<span style="color:#b5651d">“$1”</span>', { disabled: true }),
      regex("r2", "去掉多余空行", "/\\n{3,}/g", "\n\n", { order: 1 }),
      regex("r3", "状态栏美化", "/<details><summary>状态<\\/summary>([\\s\\S]*?)<\\/details>/g", '<div style="border:1px solid currentColor;border-radius:8px;padding:8px 12px;font-size:13px;opacity:.85">$1</div>', { cardId: "c-fox" }),
    ]);
    await db.apiPresets.bulkPut(presets.map((p) => ({ ...p, protocol: "openai", providerId: "custom", baseUrl: model, apiKey: "sk-fake", model: "fake-large", cachedModels: ["fake-large", "fake-small"] })));
    await db.settings.put({
      ...settings, uiStyle: look, experimentalLooks: isExperimental(look), theme, uiMode: mode, welcomeDone: true,
      allowedRegexOwners: ["c-fox"], askedRegexOwners: ["c-fox"], memoryAutoArchiveSteps: 0,
      smallModelConfig: { ...settings.smallModelConfig, autoTranslateZh: false },
    });
  });
}

/** Files the player "downloads" or uploads need no network. Blocks everything else. */
export const offline = (page) => page.route((url) => !["127.0.0.1", "localhost"].includes(url.hostname), (r) => r.abort());
