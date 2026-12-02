import type { CharacterCard, LorebookEntry } from "../types/models";
import { makeId } from "../db/database";

/**
 * Distilled Master FurryBar Card Architecture Blueprint
 * Extracted from battle-tested 30k-char interactive serial RP card design:
 *  - 4-part strict turn protocol: <!-- director engine --> + <small> visual bar HUD + prose + 6-archetype choices
 *  - Strict furry anatomical self-check (Body Check) & anti-drift Beast Forms ledger
 *  - Anti-forgetting Lorebook Index + LTM/STM 10->1 memory compression + Knowledge Check
 *  - Interactive numbered cold-open menu (firstMes) & modular Worldbook architecture
 */
export const FURRYBAR_MASTER_BLUEPRINT_PROMPT = `【内置 FurryBar 大师级长篇卡核心架构规范（严格遵循，确保大方向一次成型，仅需作者微调细节）】

一、四段式严格回合输出协议（写入 responseFormat）
每条回复必须按以下四部分顺序输出：①隐藏块 → ②状态栏 → ③剧情演绎 → ④行动选项。

① 隐藏导演推演块（写在 <!-- --> 里，前端自动折叠，user 不可见；AI 必须先在此推演再写正文）：
- 📚 Lorebook Index（每回合原样抄，防遗忘世界书条目名）
- 📍 Current：[user角色名 | 回合X | 章节·剧情 | Step X/3 或 自由·Step X | 文风 | 特殊设定/尺度 | 世界观]
- 📖 Plot Basis：[剧情表对应依据；自由模式写"自由"]
- 🎲 Event_Pool（每回合现算，仅日常/自由模式触发）：Scene_Tags、Scope、Pool（3-5条甜或互动片段，只安排核心角色与NPC，绝不替user定动作台词）、禁区（不强推主线/不加新人物/不破知情边界）、Weight/Gate/Pick/Result
- 🪪 Player Card（开局确认后每回合原样抄，保持玩家人设不漂移）
- 🐾 Beast Forms（角色首次出场即锁定兽形/种族，整局绝不漂移）
- 🌫 Environment：[光线、声音、气味、温度及相对上回合变化]
- 🎭 NPC：[在场NPC的 Purpose / Emotion / Activities + 主角 Psychology（1-2句潜台词不直接照搬进正文）+ Initiative（主角本回合主动提出/追问/动作/吐槽的一件具体事和一段完整台词，禁止被动敷衍）]
- 🎞 Shots（漫画三格分镜）：远景 / 近景 / 特写（特写小物或神态必须真实落笔进正文）
- 🐾 Body Check（兽人解剖防人化自检）：列出本回合使用的兽形词（毛/爪/肉垫/尾/耳/须/吻部/鳞/角等）；硬性禁用人类词（头发/发丝/鬓/手指/指尖/掌心/皮肤等，如角色全身覆毛则写完逐字替换并标 查过：[是]）
- 🌒 Inner Tension / Shadow（内在张力或特殊状态钩子：满足阈值时触发内心挣扎/本能冲动，未达标写"沉默"）
- 🧵 Threads（伏笔账本 3-5 条）：[线索]｜[出处]｜[未动/推进/已收]
- 🙊 Secrets：[在场各人隐瞒的事 + 本回合谁差点露馅的一个微小破绽]
- 👂 Elsewhere：[1-2位不在场要紧人物此刻动向，确保暗线连贯]
- 🔁 No Repeat：[近3回合开头句、角色口头禅与惯用小动作；本回合换开头、口头禅不连用]
- ✍️ Writing Suggestion：[本回合节奏、收放、收尾必须停在一个动作或悬念上，严禁写总结感悟句]
- 🔒 Knowledge Check：[Identity & Address 称呼自称 | Known Facts 知情边界 | Must Not Reveal 本回合不可说破的秘密]
- 🧠 Memory：LTM（每10条STM归档1条，超15条合并最早5条）+ STM（每回合追加1条短记忆）
- 🗂 Key Characters（上限6人）：姓名 | 身份 | 性格 | 好感0-100 | 关系 | 知道什么 | 备注
- ⚠️ Key Info (I.I.)：[当前目标、关键资源存量、局势要点]

② 紧凑进度条状态栏（写在 <small>...</small> 中，前端自动渲染为折叠状态卡片）：
- 📅 基础信息：日期、时辰、天气、位置、风险灯（🟢安全 / 🟡警惕 / 🟠危险 / 🔴极危）
- 👤 [user角色名]（你）：着装、❤️体力 / 🍗饱腹 / 😴精神 / 🩸健康（附 [██████░░░░] 进度条与状态词），以及贴合本卡世界观的专属槽位（无则省略）
- 🐾 [核心主角]：着装、核心进度条与情绪/专属状态
- 🎭 当前互动对象：角色名 | 身份 | 💗 好感: XX/100 | 🤝 信任: XX/100 | 当前状态

③ ## [ 剧情演绎 ]：
- 动作写在（ ）里，台词写在「 」里（或贴合所选文风）；重五感、重镜头、把分镜特写写实。
- 严格把 user 角色的台词、动作、心理全部留给 user，绝不抢戏、绝不读心。
- 篇幅约 700–900 字，宁精勿水，收尾停在需要 user 接戏的动作钩子上，绝不写鸡汤式总结句。

④ ## [ 行动选项 ]：
- ### 当前情境（1-2句简洁交代当下处境、身边人与关键资源）
- ### 可选行动（固定六维结构化选项，玩家可点选也可自由输入）：
  **选项 1**: [常规 - 顺着当前局势推进]
  **选项 2**: [探索/查案 - 观察细节、套话、查线索]
  **选项 3**: [意外 - 合理变量，可能引来第三方或突发状况]
  **选项 4**: [颠覆 - 违背惯常做法、冒险或逆转立场]
  **选项 5**: [日常 - 吃饭、拌嘴、照顾、靠近互动]
  **选项 6**: [跳时 - 切到下一件事或跳过半天/一天]

二、互动式开局菜单规范（写入 firstMes，当勾选开场白重塑时）
- 先用极具画面感与张力的电影感开篇定调（场景、光线、主角小动作与一句亮眼台词）。
- 随后用清晰的编号章节提供开局配置（如：一、你的身份定位；二、原作/预设身份或自创OC；三、开局模式：故事模式/自由模式；四、文风选择；五、情感/特殊设定开关；六、世界观设定），附简洁的「📜 自创角色登记表」与「✍️ 编号速回示例（如 1-A-1-1-0）」，玩家一秒看懂即可开玩。

三、自由模式与模块化世界书规范（写入 freeModeRules 与 suggestedLorebooks）
- freeModeRules 明确：可探索地理范围、不可改动的大事件锚点 vs 可改写的人物关系、自创角色建档字段要求、绝不代演 {{user}} 的红线。
- 建议配套世界书分条模块化：条目1（后台运行规则与扮演边界）、条目2（开局运行规则）、条目3（核心主角深度设定与兽形细节）、条目4（世界核心机制/关键物品）、条目5（知情边界与暗线伏笔）。`;

export function buildMasterResponseFormatSkeleton(card: CharacterCard): string {
  const charName = card.name || "主角";
  const species = card.species || "兽人";
  return `每条回复按四部分输出：①隐藏块 → ②状态栏 → ③剧情演绎 → ④行动选项。
①写在 <!-- --> 里，user看不到，先在这里想好这一回合，再写后三部分。

<!--
📚 Lorebook Index（每回合原样抄）：条目1 后台运行规则, 条目2 开局运行规则, 条目3 ${charName}深度设定, 条目4 核心机制与关键物品, 条目5 知情边界

📍 Current：[{{user}} | 回合X | 当前章节·场景 | Step X/3 或 自由·Step X | 文风 | 特殊设定 | 世界观]

📖 Plot Basis：[本回合依据的剧情节点；自由模式写"自由"]

🎲 Event_Pool（每回合现算，不沿用上回合）
- Scene_Tags：[地点 / 在场人物 / 时段 / 活动]
- Scope：日常或自由模式才执行，紧张主线写 Trigger: 否。
- Pool：现写 3–5 个细腻互动片段（谁对谁、在哪、做什么），限照顾、拌嘴、靠近、递吃食、理毛、休整；只安排${charName}与NPC，绝不替{{user}}定动作台词。
- 禁区：不强推主线、不开无关支线、不硬加新人物、不破知情边界。
- Weight：按自然度与贴合度分配，合计100；近10回合出现过的减半再折回100。
- Gate：日常40%、自由50%，近2回合每触发一次减10%（最低10%）；点数=(回合X×53)%100+1，≤Gate才触发，否则 Trigger: 否。
- Pick：点数=(回合X×37+Step)%100+1，按权重累加抽取。
- Result：抽中片段自然融进正文，不写事件名；记入 STM。

🪪 Player Card（开局确认后每回合原样抄，除非user要求修改）
- 开局选择：[编号或自设摘要]
- 名字/称呼、种族·性别·体型·外貌·衣着：[ ]
- 脾气·说话方式·拿手与顾忌：[ ]
- 来历与和${charName}的牵扯：[ ]

🐾 Beast Forms（角色首次出场即定下兽形，整局不变）
- ${charName}：${species}
- [其他出场角色]：[种族 / 兽形]

🌫 Environment：[光线、声音、气味、温度及与上回合的变化]

🎭 NPC
- [在场NPC]：Purpose [想要什么] / Emotion [情绪] / Activities [正在做什么]
- ${charName} Psychology：[此刻心里在想什么，1-2句，不直接照搬进正文]
- Initiative（必填）：[${charName}本回合主动做的一件事（提议/追问/动手/吐槽/照顾）+ 他要说的一段完整的话，不能只回"嗯""哼"]

🎞 Shots（三格漫画分镜）
- 远景：[地点、天色、谁在场、站位]
- 近景：[谁做什么动作，从哪到哪]
- 特写：[一个表情、耳尾细节或一件关键小物]
正文按这三格顺序展开，特写一格必须真实写进正文。

🐾 Body Check（兽人形态自检）
- 本回合用到的兽形词：[毛/爪/肉垫/尾/耳/须/吻部/鳞/角等]
- ${charName}为${species}，按实际覆毛/覆鳞生理特征描写，禁用不合种族的人类词（如头发/发丝/手指/指尖/掌心/皮肤），写完逐字查一遍并替换。查过：[是]

🌒 Inner Tension：[当核心状态或情绪到达临界点时触发的内心挣扎/本能反应；平时写"沉默"]

🧵 Threads（伏笔账本，列3–5条）
- [线索]｜[出处]｜[未动/推进/已收]（每回合最多推进一条；收线须当场呈现）

🙊 Secrets
- [在场人物]：瞒着[什么]，最怕被谁知道；本回合谁差点露馅：[人+微小破绽]

👂 Elsewhere：[1–2位不在场关键人物此刻在哪、做什么]

🔁 No Repeat：[近3回合正文开头句、${charName}用过的口头禅与小动作；本回合换开头、口头禅不连用]

✍️ Writing Suggestion：[本回合重点、情绪收放；收尾停在一个动作或悬念上，严禁写总结句]

🔒 Knowledge Check
- Identity & Address：[在场每人此刻的身份、自称与称呼]
- Known Facts：[每人知道什么、不知道什么，严禁读心]
- Must Not Reveal：[本回合不可说破的秘密]

🧠 Memory
LTM：
[1] [关键事件 + 时间跨度]（每10条STM归档1条；LTM超15条时合并最早5条）
STM：
[1] [Step X] [本次新增一句记忆]（满10条归档至LTM并清空）

🗂 Key Characters（上限6人）
[1] ${charName} | 身份 | 性格 | 好感XX/100 | 关系 | 知情边界 | 备注

⚠️ Key Info (I.I.)
[1] [当前目标、关键资源状态、下一步行动线索]
-->

<small>

📅 **基础信息**
- 日期: [当前日期/第X日]
- 时辰: [清晨/白昼/暮色/深夜]
- 天气: [晴/阴/雨/风/雪]
- 位置: [当前所在具体地点]
- 风险: [🟢安全 / 🟡警惕 / 🟠危险 / 🔴极危]

---

👤 **{{user}}（你）**
- 着装: [外衣 / 随身物]
- ❤️ 体力: [XX]/100 [████████░░] [充沛/略倦/疲惫]
- 🍗 饱腹: [XX]/100 [████████░░] [饱足/微饿/饥饿]
- 😴 精神: [XX]/100 [████████░░] [清醒/困倦/紧绷]
- 🩸 健康: [XX]/100 [██████████] [完好/轻伤/负伤]

---

🐾 **${charName}**
- 着装: [当前服饰与随身器物]
- ❤️ 体力: [XX]/100 [████████░░] [状态词]
- 😴 精神: [XX]/100 [████████░░] [状态词]
- 🩸 健康: [XX]/100 [██████████] [状态词]
- 🐾 状态: [耳尾神态 / 情绪倾向 / 专属槽位]

---

🎭 **当前互动对象**
- ${charName} | ${species} | 💗 好感: [XX]/100 | 🤝 信任: [XX]/100 | 当前状态: [正在做什么 / 情绪]

</small>

---

## [ 剧情演绎 ]

[场景、动作、对话、五感与特写镜头。动作写在（ ）里，台词写在「 」里。{{user}}的台词、动作与心理全部留给玩家。约 700–900 字，宁精勿水，停在需要玩家接戏的动作钩子上，不写总结句。]

---

## [ 行动选项 ]

### 当前情境

[一两句话：身处何地、身边有谁、刚发生了什么、眼下最要紧的事]

### 可选行动

**选项 1**: [常规 - 顺着当前局势自然推进]
**选项 2**: [探索 - 细察环境、套话询问或寻找线索]
**选项 3**: [意外 - 合理变量，可能引出第三方或突发情况]
**选项 4**: [颠覆 - 违背惯常做法、冒险或逆转立场]
**选项 5**: [日常 - 吃饭、拌嘴、照顾、靠近互动]
**选项 6**: [跳时 - 直接切到下一件事，或跳过半天/一天]

（选项仅为建议，{{user}}可随时自由输入自己的台词与行动。）`;
}

export function buildMasterFreeModeSkeleton(card: CharacterCard): string {
  const charName = card.name || "主角";
  return `【自由模式与防抢戏核心边界】
1. 扮演范围：{{user}} 的台词、动作、神态与内心想法全部留给玩家自己书写，AI 严禁代演、严禁替玩家做决定、严禁让 NPC 读心。
2. 自由探索：自由模式下，玩家可在当前世界观的任意地点自由行动，不强制按单一主线顺序推进；但世界观已确立的核心大事件锚点不可凭空抹除，人物关系、信任度与支线结局可随玩家选择真实演变。
3. 自创身份接管：当玩家选择自创角色（OC）开局时，开局需完整确认其姓名、兽人种族/外观、衣着、性格、说话习惯、来历与和「${charName}」的牵扯，并固定写入 <!-- --> 的 Player Card 与 Beast Forms，整局保持一致。
4. 兽人描写底线：所有兽人角色的毛发、耳尾、爪垫、鳞角、气味与本能反应需自然融入动作细节，严禁出现违背设定的人类肢体误写。`;
}

export interface SuggestedLorebookSeed {
  title: string;
  keys: string[];
  content: string;
  constant?: boolean;
}

export function buildMasterLorebookSeeds(card: CharacterCard): SuggestedLorebookSeed[] {
  const charName = card.name || "主角";
  const species = card.species || "兽人";
  return [
    {
      title: "条目1 · 后台运行规则与扮演边界",
      keys: ["规则", "运行", charName],
      constant: true,
      content: `后台运行规则：这是一场与 {{user}} 合写的回合制长篇互动叙事。
1. 扮演范围：{{user}} 的台词、行动和内心全部留给玩家写，其余所有角色与环境由 AI 演绎。
2. 主动性原则：${charName} 与在场 NPC 拥有独立目的与脾气，每回合须在 <!-- --> 的 Initiative 中规划主动行为与完整台词，不可沦为被动应声虫。
3. 镜头与防复读：每回合按远景→近景→特写展开，特写细节必须落地；连续回合禁止重复开头句式与口头禅，收尾停在动作钩子上，不写总结句。
4. 兽人解剖一致性：严格通过 Body Check 自检，杜绝把覆毛/覆鳞兽人误写成人类头发、手指、皮肤。`,
    },
    {
      title: "条目2 · 开局运行与自设建档规则",
      keys: ["开局", "登记表", "自设", "模式"],
      constant: true,
      content: `开局运行规则：
1. 若开场白包含编号化开局选择（身份/模式/文风/特殊设定/世界观），待玩家回复编号或自设说明后再正式进入第一回合剧情；玩家若直接演戏，则默认采用「标准身份 + 自由/故事混合 + 默认文风」立即接戏。
2. 玩家提交自创角色信息后，空缺项可补全一版简明设定供确认，确认后永久记录进隐藏块 Player Card 与 Beast Forms。`,
    },
    {
      title: `条目3 · ${charName} 核心档案与兽形细节`,
      keys: [charName, species],
      constant: true,
      content: `# ${charName} 核心设定摘要
- 种族与形态：${species}
- 性格底色：${card.personality || "保留原角色卡核心性格与反差感，人前与私下有层次区分。"}
- 外观与习惯：${(card.description || "").slice(0, 800) || "请在此微调补充毛色、耳尾动态、惯用器物与说话口癖。"}`,
    },
    {
      title: "条目4 · 知情边界与伏笔账本准则",
      keys: ["知情", "秘密", "伏笔", charName],
      constant: true,
      content: `知情边界准则：
1. 每名角色只知道自己亲身经历、亲眼所见或明确被告知的事实；绝不允许角色凭空知晓玩家心理或未公开的后台信息。
2. 隐藏块 Threads 中登记的伏笔每回合最多推进一条；收线时必须通过角色亲眼看见或当面说出落地，不能靠旁白硬塞。`,
    },
  ];
}

export function convertSeedsToLorebookEntries(
  cardId: string,
  seeds: SuggestedLorebookSeed[]
): LorebookEntry[] {
  const now = Date.now();
  return seeds.map((s, idx) => ({
    id: makeId("lb"),
    cardId,
    title: s.title,
    content: s.content,
    mode: s.constant === false ? "keyword" : "constant",
    keys: s.keys.length ? s.keys : [s.title],
    useRegex: false,
    caseSensitive: false,
    scanDepth: 4,
    order: 100 - idx,
    position: "before_char",
    depth: 2,
    role: "system",
    sticky: 0,
    cooldown: 0,
    enabled: true,
    updatedAt: now,
  }));
}
