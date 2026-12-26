// A workshop of its own for looking at the app and for tests: made-up cards with covers drawn here.
// Nothing goes out to the network. serveWorkshop(page) before the section is opened.

const SKIES = [
  ["#1c2b3a", "#4f7182", "#e8c48f"], ["#2b1d2c", "#83476a", "#f0b28d"], ["#12302c", "#3d7b69", "#d9e2a6"],
  ["#2d2417", "#8a6233", "#f1d9a0"], ["#19203f", "#4a5aa0", "#c9d2f2"], ["#3a1c18", "#a34a36", "#f3c08a"],
  ["#20262b", "#66757d", "#dfe4df"], ["#23331b", "#6c8a3f", "#f0e6a8"],
];
const EARS = {
  fox: "M150 250 L165 120 L225 205 Z M330 250 L315 120 L255 205 Z",
  wolf: "M148 240 L172 105 L222 200 Z M332 240 L308 105 L258 200 Z",
  bear: "M160 215 a34 34 0 1 1 62 -26 Z M320 215 a34 34 0 1 0 -62 -26 Z",
  otter: "M156 235 a20 20 0 1 1 34 -24 Z M324 235 a20 20 0 1 0 -34 -24 Z",
  dragon: "M170 215 C120 150 130 100 96 70 C160 82 205 130 222 196 Z M310 215 C360 150 350 100 384 70 C320 82 275 130 258 196 Z",
  hare: "M196 210 C150 130 160 60 188 34 C222 70 226 140 226 200 Z M284 210 C330 130 320 60 292 34 C258 70 254 140 254 200 Z",
};

/** A figure before an evening sky, or a place without anybody. */
function cover(seed, animal, [width, height] = [480, 640]) {
  const [dark, middle, light] = SKIES[seed % SKIES.length];
  const moon = 90 + ((seed * 73) % 300);
  const hills = `M0 ${430 + (seed % 5) * 14} C120 ${360 + (seed % 7) * 12} 220 ${470 - (seed % 4) * 16} 480 ${390 + (seed % 3) * 20} V640 H0 Z`;
  const place = seed % 2
    ? `<path d="M340 470 L352 210 h36 L400 470 Z M344 210 h52 v-30 h-52 Z M340 180 L370 148 L400 180 Z" fill="${dark}"/><circle cx="370" cy="195" r="46" fill="${light}" opacity=".35"/>`
    : `<path d="M90 480 V300 L160 240 L230 300 V480 Z M270 480 V340 L330 290 L390 340 V480 Z" fill="${dark}"/><path d="M140 360 h34 v44 h-34 Z M314 390 h30 v38 h-30 Z" fill="${light}"/>`;
  const figure = animal
    ? `<g fill="${dark}"><path d="${EARS[animal]}"/><ellipse cx="240" cy="270" rx="92" ry="100"/><path d="M60 640 C80 450 150 375 240 372 C330 375 400 450 420 640 Z"/></g>
       <path d="M150 440 C200 480 280 480 330 440 L342 474 C284 520 196 520 138 474 Z" fill="${light}" opacity=".8"/>`
    : place;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 480 640" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${dark}"/><stop offset=".62" stop-color="${middle}"/><stop offset="1" stop-color="${light}"/></linearGradient></defs>
    <rect width="480" height="640" fill="url(#s)"/><circle cx="${moon}" cy="130" r="${34 + (seed % 4) * 9}" fill="${light}" opacity=".9"/>
    <path d="${hills}" fill="${dark}" opacity=".55"/>${figure}</svg>`;
}

const PIECES = [
  ["海雾邮局", "fox", "夜班的狐狸邮差只收没有落款的信", "雾里的人"],
  ["石桥钟表铺", "bear", "店主是一头棕熊，只修停过一次的表", "半截铅笔"],
  ["The Lighthouse Keeper of Saint Orrin's Point", "wolf", "He has kept the light for thirty years. Tonight it answers someone.", "harrowgate"],
  ["林间寄宿簿", "hare", "每位住客都要写下一件没做完的事，再选一间房", "三月兔"],
  ["末班渡轮", null, "船铃响了三下，乘客名单上多了你的名字", "雾里的人"],
  ["Ember and Ash", "dragon", "An old dragon runs a glass workshop at the edge of the desert.", "Kestrel"],
  ["雪线以上：北境守望者与第七次没有结束的冬天", "wolf", "哨所里剩下四个人和一头会说话的老狼，补给还有九天", "长夜灯火编辑部"],
  ["水獭领航员", "otter", "认得每一条暗流，唯独不肯再走那一条", "半截铅笔"],
  ["茶馆与剑", "fox", "掌柜的不问来路，只问你要热的还是凉的", "江边人"],
  ["The Cartographer's Apprentice", "hare", "Maps that change when nobody looks at them.", "Kestrel"],
  ["龙脊山修书人", "dragon", "他用自己的鳞片补书脊", "雨山"],
  ["旧城区侦探社", "wolf", "委托费可以用秘密来付", "江边人"],
];

const plain = (over) => ({
  source: "chub", name: "", author: "", tagline: "", description: "", firstMesPreview: "",
  tags: ["Furry", "剧情", "兽人"], tokenCount: 3200, hasLorebook: true, lorebookCount: 8, firstMesLength: 640,
  coverUrl: "", downloadFormat: "json", likes: 8, updatedAt: "2026-11-02T10:00:00Z",
  safetyReport: { nsfwFlag: false, passedBlacklist: true, passedQualityGate: true }, ...over,
});
const OPENING = "夜色渐深，邮局的门仍半开着。{{char}}把灯芯挑亮了一点，抬头看你。\n\n“先把伞放下吧，{{user}}。这里的雨不打算停。”\n\n柜台上摊着一叠没有落款的信，最上面那封的墨迹还没干。你认得那个字迹，那是你自己的。";

export const cards = Array.from({ length: 34 }, (_, i) => {
  const [name, animal, tagline, author] = PIECES[i % PIECES.length];
  const again = Math.floor(i / PIECES.length);
  const english = /^[A-Z]/.test(name);
  return plain({
    remoteId: `made-up/card-${i}`, name: again ? `${name} ${["", "二", "三"][again]}` : name, author, tagline,
    description: english
      ? `${tagline}\n\nA slow story about promises, weather and the people who stay behind. The anthro cast is small, and every one of them remembers what you said last time.`
      : `${tagline}。\n\n一个讲承诺、天气和留下来的人的慢故事。出场的兽人不多，每一位都记得你上次说过的话。\n\n- 时间线从入冬开始，按天推进\n- 重要物件会留在原处，直到有人动它\n- 没有唯一的结局\n\n作者建议一次读一幕，不必着急。镇上的人各有各的打算，问得太快反而问不出来。`,
    firstMesPreview: english ? "The lamp turns once before he looks up. “You are late,” {{char}} says, “but so is the tide.”" : OPENING,
    tags: english ? ["Furry", "Anthro", "Mystery", "Slow Burn", "English"] : ["Furry", "兽人", "剧情", "悬疑", "慢热"],
    tokenCount: 2400 + ((i * 977) % 9000), lorebookCount: (i * 5) % 23, hasLorebook: (i * 5) % 23 > 0,
    firstMesLength: i % 6 === 4 ? 0 : 320 + ((i * 331) % 1900),
    source: ["chub", "wyvern", "pygmalion", "charactertavern"][i % 4],
    coverUrl: i % 11 === 7 ? "" : i % 11 === 9 ? "http://127.0.0.1/made-up/broken.svg" : `http://127.0.0.1/made-up/${i}-${animal ?? "place"}.svg`,
    isEnglishLikely: english,
  });
});
export const series = plain({
  source: "wyvern", remoteId: "made-up/fog-0", name: "海雾镇三部曲", author: "雾里的人", tagline: "三张卡，一座镇子，同一场雾",
  description: "一座地图上没有的港口。", coverUrl: "http://127.0.0.1/made-up/40-place.svg", tokenCount: 14200, lorebookCount: 31,
  series: { id: "a".repeat(64), name: "海雾镇三部曲", index: 0, count: 4 },
});
series.seriesMembers = ["雾起", "潮信", "灯灭之后"].map((name, index) => plain({
  source: "wyvern", remoteId: `made-up/fog-${index}`, name, author: series.author, tagline: ["第一夜，雾从港口往里走", "退潮以后，码头上多出一行脚印", "灯塔熄了，有人还在数船"][index],
  description: "兽人居民的港口小镇。", firstMesPreview: OPENING, series: { ...series.series, index },
}));
export const adult = plain({
  remoteId: "made-up/adult", name: "午夜酒吧", author: "Kestrel", tagline: "成年人的故事，打烊以后开始", description: "两位成年兽人经营的酒吧。",
  coverUrl: "http://127.0.0.1/made-up/21-wolf.svg", safetyReport: { nsfwFlag: true, passedBlacklist: true, passedQualityGate: true },
});
const slight = plain({ remoteId: "made-up/slight", name: "便利店的狼", author: "雨山", tagline: "随便聊聊", tokenCount: 420, hasLorebook: false, lorebookCount: 0, firstMesLength: 80 });
const costume = plain({ remoteId: "made-up/costume", name: "戴猫耳的店员", author: "雨山", tagline: "只是戴着发箍的人类店员", tags: ["kemonomimi"], description: "人类。" });

export const rules = { minTokens: 400, minFirstMesLength: 60, requireFurryOnly: true, requireLorebookDefault: false, blacklist: [], nsfwAvoidList: [], blockNsfw: true };
const SOURCES = [["chub", 124], ["wyvern", 96], ["pygmalion", 41], ["charactertavern", 58], ["risurealm", 12]];

/** What the player gets for a card, as the site would send it. */
const file = (item) => ({
  spec: "chara_card_v2", spec_version: "2.0",
  data: { name: item.name, description: item.description, personality: "", scenario: "", first_mes: item.firstMesPreview || "你好。", mes_example: "", creator: item.author, creator_notes: item.tagline, tags: item.tags, alternate_greetings: [] },
});

/**
 * Answers for the workshop. The returned object can be changed at any time:
 * fail (status or "network"), silent (names of sites), delay (ms), empty, rules,
 * failDownload (part of an id), and `asked` lists the searches that came in.
 */
export async function serveWorkshop(page, change = {}) {
  const shop = { fail: null, failMore: null, silent: [], delay: 0, empty: false, rules, failDownload: null, downloadDelay: 0, asked: [], downloads: [], ...change };
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  await page.route((url) => url.pathname.startsWith("/made-up/"), (route) => {
    const [, seed, animal, size] = /\/(\d+)-(\w+?)(-tall|-wide)?\.svg$/.exec(route.request().url()) ?? [];
    if (!seed) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: "image/svg+xml", body: cover(Number(seed), animal === "place" ? null : animal, size === "-wide" ? [960, 540] : undefined) });
  });
  await page.route("**/api/discover/filter-config", (route) => route.fulfill({ json: shop.rules }));
  await page.route("**/api/ai-helper/translate", (route) => {
    const { items } = route.request().postDataJSON();
    return route.fulfill({ json: { translations: Object.fromEntries(items.map(({ id, text }) => [id, ({
      "The Lighthouse Keeper of Saint Orrin's Point": "圣奥林角的守灯人", "Ember and Ash": "余烬与灰", "The Cartographer's Apprentice": "制图师的学徒",
    })[text] ?? `译：${text.slice(0, 40)}`])) } });
  });
  await page.route("**/api/discover/search?**", async (route) => {
    const q = Object.fromEntries(new URL(route.request().url()).searchParams);
    shop.asked.push(q);
    if (shop.delay) await wait(shop.delay);
    const number = Number(q.page);
    if (shop.fail === "network" || (number > 1 && shop.failMore === "network")) return route.abort();
    if (shop.fail || (number > 1 && shop.failMore)) return route.fulfill({ status: shop.fail || shop.failMore, body: "" });
    const wanted = (q.q ?? "").toLowerCase();
    const allowed = /^18/.test(q.contentRating) ? [adult, series, ...cards] : [series, ...cards];
    const found = shop.empty ? [] : allowed.filter((c) => {
      if (q.onlyNsfw && !c.safetyReport.nsfwFlag) return false;
      if (q.genre === "科幻") return false;
      if (q.language === "en" && !c.isEnglishLikely) return false;
      if (q.species === "犬科" && !/wolf/.test(c.coverUrl)) return false;
      return !wanted || [c.name, c.author, c.tagline, c.coverUrl, ...c.tags].join(" ").toLowerCase().includes(wanted);
    });
    const all = found.length > 6 ? [...found.slice(0, 5), slight, costume, ...found.slice(5)] : found;
    const limit = Number(q.limit);
    return route.fulfill({ json: {
      items: all.slice((number - 1) * limit, number * limit), total: all.length, totalPages: Math.max(1, Math.ceil(all.length / limit)), currentPage: number,
      filteredOutCount: 37, filterConfig: shop.rules,
      sources: SOURCES.map(([source, count]) => shop.silent.includes(source)
        ? { source, label: source, ok: false, count: 0, error: "HTTP 503 from upstream" }
        : { source, label: source, ok: true, count, cached: source === "wyvern" }),
    } }).catch(() => {});
  });
  const download = async (route, item) => {
    shop.downloads.push(item.remoteId);
    if (shop.downloadDelay) await wait(shop.downloadDelay);
    if (shop.failDownload && item.remoteId.includes(shop.failDownload)) return route.fulfill({ status: 502, body: "" });
    return route.fulfill({
      body: JSON.stringify(file(item)), contentType: "application/json",
      headers: { "X-Atelier-Filename": encodeURIComponent(`${item.name}.json`) },
    }).catch(() => {});
  };
  await page.route("**/api/discover/download/**", (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").slice(5).join("/"));
    return download(route, [...cards, adult, ...series.seriesMembers].find((c) => c.remoteId === id) ?? cards[0]);
  });
  await page.route("**/api/discover/import-url", (route) => {
    const { url } = route.request().postDataJSON();
    if (!/made-up/.test(url)) return route.fulfill({ status: 502, json: { error: "这个地址里没有角色卡" } });
    return download(route, cards[1]);
  });
  return shop;
}
