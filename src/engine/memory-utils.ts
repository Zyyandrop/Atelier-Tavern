import type {
  CharacterCard,
  ChatMessage,
  HiddenBlockMode,
  IntimacyPacing,
  MemoryAnchorCategory,
  MemoryDetailAnchor,
  SessionMemoryState,
  ShortTermStepNote,
} from "../types/models";

export const MEMORY_ANCHOR_CATEGORIES: Array<{
  id: MemoryAnchorCategory;
  label: string;
  badge: string;
  badgeEn: string;
  hint: string;
}> = [
  {
    id: "item_clue",
    label: "物品与线索",
    badge: "物品线索",
    badgeEn: "Items and clues",
    hint: "道具、信物、存放位置、关键物证",
  },
  {
    id: "promise_hook",
    label: "承诺与伏笔",
    badge: "承诺伏笔",
    badgeEn: "Promises and leads",
    hint: "约定时间地点、未兑现承诺、暗线伏笔",
  },
  {
    id: "trait_bond",
    label: "习性与关系微细节",
    badge: "习性关系",
    badgeEn: "Traits and bonds",
    hint: "伤痕、耳尾敏感点、称呼变化、隐秘习惯",
  },
  {
    id: "world_state",
    label: "地点与局势",
    badge: "局势时间",
    badgeEn: "World and timeline",
    hint: "当前时间线、伤势状态、阵营与NPC立场",
  },
];

export function createDefaultSessionMemory(
  defaultAutoArchiveSteps = 10
): SessionMemoryState {
  const steps = Math.max(0, Math.min(30, Number(defaultAutoArchiveSteps) || 0));
  return {
    enabled: true,
    autoArchive: steps > 0,
    keepRecentCount: 12,
    batchSize: steps > 0 ? steps : 10,
    archivedUpToSeq: -1,
    shortTermSteps: [],
    chapters: [],
    anchors: [],
    updatedAt: Date.now(),
  };
}

export function normalizeSessionMemory(
  raw?: SessionMemoryState | null,
  defaultAutoArchiveSteps = 10
): SessionMemoryState {
  if (!raw) return createDefaultSessionMemory(defaultAutoArchiveSteps);
  return {
    enabled: raw.enabled !== false,
    autoArchive: Boolean(raw.autoArchive),
    keepRecentCount: Math.max(4, Math.min(40, Number(raw.keepRecentCount) || 12)),
    batchSize: Math.max(4, Math.min(30, Number(raw.batchSize) || 10)),
    archivedUpToSeq:
      typeof raw.archivedUpToSeq === "number" ? raw.archivedUpToSeq : -1,
    shortTermSteps: Array.isArray(raw.shortTermSteps) ? raw.shortTermSteps : [],
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    anchors: Array.isArray(raw.anchors) ? raw.anchors : [],
    updatedAt: raw.updatedAt || Date.now(),
  };
}

export function getArchiveCandidateMessages(
  messages: ChatMessage[],
  memory: SessionMemoryState
): ChatMessage[] {
  const sorted = messages.slice().sort((a, b) => a.seq - b.seq);
  if (sorted.length <= memory.keepRecentCount) return [];
  const cutoffIdx = sorted.length - memory.keepRecentCount;
  const older = sorted.slice(0, cutoffIdx);
  // What the player keeps from the model must not come back as a summary.
  return older.filter((m) => m.seq > memory.archivedUpToSeq && !m.excludedFromContext);
}

export function selectActiveWindowMessages(
  messages: ChatMessage[],
  memory?: SessionMemoryState | null
): {
  activeMessages: ChatMessage[];
  archivedCount: number;
} {
  const sorted = messages.slice().sort((a, b) => a.seq - b.seq);
  if (
    !memory ||
    !memory.enabled ||
    memory.archivedUpToSeq < 0 ||
    (memory.chapters.length === 0 && memory.anchors.every((a) => a.resolved))
  ) {
    return { activeMessages: sorted, archivedCount: 0 };
  }

  const keepRecent = Math.max(4, memory.keepRecentCount || 12);
  const recentFloorIdx = Math.max(0, sorted.length - keepRecent);
  const activeMessages = sorted.filter(
    (m, idx) => idx >= recentFloorIdx || m.seq > memory.archivedUpToSeq
  );
  return {
    activeMessages,
    archivedCount: sorted.length - activeMessages.length,
  };
}

export function buildMemoryPromptSection(memory?: SessionMemoryState | null): {
  text: string;
  staticChaptersText: string;
  dynamicAnchorsText: string;
  chapterCount: number;
  activeAnchorCount: number;
} {
  if (!memory || !memory.enabled) {
    return {
      text: "",
      staticChaptersText: "",
      dynamicAnchorsText: "",
      chapterCount: 0,
      activeAnchorCount: 0,
    };
  }

  const chapters = memory.chapters
    .slice()
    .sort((a, b) => a.fromSeq - b.fromSeq);
  const activeAnchors = memory.anchors.filter((a) => !a.resolved && a.fact.trim());

  if (chapters.length === 0 && activeAnchors.length === 0) {
    return {
      text: "",
      staticChaptersText: "",
      dynamicAnchorsText: "",
      chapterCount: 0,
      activeAnchorCount: 0,
    };
  }

  let staticChaptersText = "";
  let dynamicAnchorsText = "";

  if (chapters.length > 0) {
    const chapterLines = chapters.map((ch, i) => {
      const range = `第 ${ch.fromSeq + 1}-${ch.toSeq + 1} 楼`;
      const rel = ch.relationshipDelta?.trim()
        ? `\n  关系/情绪推进：${ch.relationshipDelta.trim()}`
        : "";
      return `### 章节 ${i + 1}（${range} · ${ch.title || "剧情归档"}）\n${ch.summary.trim()}${rel}`;
    });
    staticChaptersText = `## [LONG-TERM STORY TIMELINE — APPEND-ONLY ARCHIVE]\n以下为早期已归档剧情（增量留存，非反复覆写），请与近期对话无缝衔接：\n\n${chapterLines.join(
      "\n\n"
    )}`;
  }

  if (activeAnchors.length > 0) {
    const grouped: string[] = [];
    for (const cat of MEMORY_ANCHOR_CATEGORIES) {
      const items = activeAnchors.filter((a) => a.category === cat.id);
      if (!items.length) continue;
      items.sort((a, b) => Number(b.pinned) - Number(a.pinned));
      const lines = items.map((a) => {
        const pinTag = a.pinned ? "[📌 必记铁律] " : "";
        const seqTag = typeof a.sourceSeq === "number" ? `（源自 #${a.sourceSeq + 1}）` : "";
        return `- ${pinTag}${a.fact.trim()}${seqTag}`;
      });
      grouped.push(`### ${cat.badge}\n${lines.join("\n")}`);
    }
    dynamicAnchorsText = `## [PINNED MICRO-DETAILS & CANON FACTS — NEVER FORGET OR CONTRADICT]\n以下细节锚点均从前文逐条锁定，严禁遗忘、模糊化或自相矛盾：\n\n${grouped.join(
      "\n\n"
    )}`;
  }

  const sections = [staticChaptersText, dynamicAnchorsText].filter(Boolean);

  return {
    text: sections.join("\n\n"),
    staticChaptersText,
    dynamicAnchorsText,
    chapterCount: chapters.length,
    activeAnchorCount: activeAnchors.length,
  };
}

/**
 * Detects whether a character/world card already defines its own bespoke <!-- --> director engine
 * (e.g., master FurryBar cards with Shots / Psychology / Body Check / Knowledge Check).
 */
export function cardHasCustomHiddenDirector(card?: CharacterCard | null): boolean {
  if (!card) return false;
  const combined = [
    card.responseFormat || "",
    card.systemPrompt || "",
    card.freeModeRules || "",
    card.description || "",
    card.firstMes || "",
  ].join("\n");
  if (!combined.includes("<!--")) return false;
  return /(?:Body Check|Knowledge Check|Plot Basis|Event_Pool|Lorebook Index|Shots|Psychology|Writing Suggestion|隐藏推演|导演推演|Must Not Reveal)/i.test(
    combined
  );
}

/**
 * Builds the TA Native Hidden-Block Director & Micro-Detail Protocol directive.
 * - "raw": returns null (100% hands-off)
 * - "smart": preserves bespoke card engines with non-invasive +ANCHOR / step-note hooks,
 *            or applies TA's Golden Cinema Director block to plain cards
 * - "slim": keeps all 5 prose-elevating director souls while stripping FB-era redundant echoes
 *           (Lorebook Index, Player Card copy, empty Event_Pool, repeated old LTM/STM tables)
 */
export function buildHiddenBlockDirectorDirective(
  mode: HiddenBlockMode,
  cardHasCustom: boolean,
  intimacyPacing?: IntimacyPacing
): { label: string; content: string } | null {
  if (mode === "raw") return null;

  const isEscalatedPacing =
    intimacyPacing === "direct" || intimacyPacing === "unfiltered";
  const progressCue = isEscalatedPacing
    ? "完整自然推进本轮动作与互动升温，绝不强行卡在半步或重复原地试探"
    : "推进半步后留白给 {{user}}";

  if (mode === "smart" && cardHasCustom) {
    return {
      label: "AT 智能隐藏块",
      content: `[ATELIER TAVERN — NON-INVASIVE MEMORY & MICRO-DETAIL HOOKS]
Keep this character card's native <!-- ... --> director format and prose style 100% intact.
Simply append these lightweight delta lines at the very end INSIDE the <!-- ... --> hidden block on each turn (Atelier Tavern's local engine parses them automatically at 0 cost):
- 📝 本步短记：[Step N] 用一句话记录本步发生的核心推进与动作结果（1步=1条）。
- +ANCHOR[物品|承诺|习性|局势]: 仅当本步【新出现】容易在长篇中被遗忘的具体微细节（如藏匿物品及位置、具体时间地点约定、伤疤/耳尾习性/称呼改变、未解线索）时写一行；本步无新细节则省略，严禁重复旧锚点。
- -ANCHOR: 仅当某条旧锚点在本步已被明确完成/消耗/推翻时写一行关键词；否则省略。`,
    };
  }

  if (mode === "slim") {
    return {
      label: "AT 精简导演指令",
      content: `[ATELIER TAVERN — GOLDEN SLIM DIRECTOR PROTOCOL (HIGH CRAFT · LOW OUTPUT COST)]
Before writing visible story prose, think concisely inside a single <!-- ... --> hidden block (keep total hidden block around 350-550 Chinese chars).
CRITICAL TOKEN-SAVING OVERRIDE:
- SKIP repeating static/redundant FB-era echo blocks: DO NOT output "📚 Lorebook Index", DO NOT copy-paste "🪪 Player Card", DO NOT output empty N/A "🎲 Event_Pool" placeholders, and DO NOT repeat full old "🧠 LTM/STM" or "🗂 Key Characters" tables — Atelier Tavern's native cached engine already supplies Worldbooks, Player Persona, Long-Term Chapters, and Pinned Detail Anchors automatically!
- PRESERVE ALL 5 PROSE-ELEVATING DIRECTOR SOULS inside <!-- ... -->:
<!--
📍 进度：[当前回合/章节/地点/时辰 | 本步卡点：${
        isEscalatedPacing
          ? "完整推进本轮动作与互动升温（切忌原地卡半步）"
          : "停在哪个悬念或动作前，留给 {{user}} 决策"
      }]
🎭 角色推演：[仅列本步出场角色：目的 / 真实心理潜台词(Psychology) / 起手动作与一句核心台词(Initiative)]
🎞 三镜头：[远景 → 近景 → 特写（具体声响、光影、伤痕或器物细节）]
🐾 防人化：[在场兽人种族 + 毛/爪/耳/尾/肉垫/竖瞳自检，确认无违禁人化词]
🙊 防剧透与露馅：[Must Not Reveal 禁透秘密；本步谁差点露馅或被谁暗中留意]
🔁 防复读：[换掉上回合开头句式与重复口头禅]
📝 本步短记：[Step N] 一句话记录本步核心事件与关系微变化
+ANCHOR[物品|承诺|习性|局势]: 仅登记本步新出现的具体微细节（无新增则不写）
-ANCHOR: 仅在旧约定完成/物品消耗时写关键词（无完结则不写）
-->
After closing -->, write the visible story prose, status bar (if used by the card), and action choices cleanly.`,
    };
  }

  // "smart" on a normal card without bespoke director block
  return {
    label: "AT 导演隐藏块",
    content: `[ATELIER TAVERN — GOLDEN CINEMA DIRECTOR & MICRO-DETAIL PROTOCOL]
Before writing visible story prose, briefly plan the scene inside a hidden <!-- ... --> block (automatically hidden from the story prose, ~300-480 Chinese chars):
<!--
📍 进度：[当前地点与时辰 | 本步节奏卡点：${progressCue}]
🎭 角色推演：[出场角色的真实心理潜台词(Psychology)与起手微动作(Initiative)]
🎞 三镜头：[远景氛围 → 近景互动 → 特写细节]
🐾 防人化：[确认在场兽人保持毛/耳/尾/爪/竖瞳等 Furry 质感]
🙊 防剧透：[知情边界与禁透秘密；防 NPC 未卜先知]
🔁 防复读：[避免重复上轮开头与口头禅]
📝 本步短记：[Step N] 一句话记录本步核心事件
+ANCHOR[物品|承诺|习性|局势]: 本步新出现且不可遗忘的具体小细节（无新增则不写）
-ANCHOR: 已完成/消耗的旧锚点关键词（无则不写）
-->
Keep hidden planning strictly inside <!-- ... --> and never mention it in the story prose.`,
  };
}

export interface TrailingChoiceSlot {
  idx: number;
  tag: string;
  spec: string;
}

const SLOT_NORMAL_1 = {
  tag: "常规选项",
  spec: "常规选项 - 最符合角色性格与当前情境的正常反应",
};
const SLOT_NORMAL_2 = {
  tag: "常规选项",
  spec: "常规选项 - 另一个合理但侧重点不同的正常行动",
};
const SLOT_SURPRISE = {
  tag: "意外选项",
  spec: "意外选项 - 略显出格但仍在情理之中，可能引发小波澜或开启支线",
};
const SLOT_SUBVERT = {
  tag: "颠覆选项",
  spec: "颠覆选项 - 完全出乎意料，将故事引向截然不同的方向",
};
const SLOT_MYSTERY = {
  tag: "暗线选项",
  spec: "暗线/探索选项 - 主动追查隐秘细节、环境线索或试探角色隐藏的秘密",
};
const SLOT_INTIMATE_BY_PACING: Record<IntimacyPacing, { tag: string; spec: string }> = {
  slow_burn: {
    tag: "亲密选项",
    spec: "亲密选项 - 含蓄试探与暧昧拉扯（贴近距离、眼神交汇、轻触耳尾或低声撩拨）",
  },
  natural: {
    tag: "亲密选项",
    spec: "亲密选项 - 导向浪漫、暧昧或带有性意味的互动，顺势推进彼此亲密关系",
  },
  direct: {
    tag: "亲密破冰",
    spec: "亲密破冰 - 主动打破暧昧僵局，直接跨过临界点的亲密接触、热吻或明确邀约，拒绝原地试探与退缩",
  },
  unfiltered: {
    tag: "高热直推",
    spec: "高热直推 - 直接进入深度亲密互动或实质性行为推进（随当前阶段逐层升温，明确踩线不回避、不拉灯）",
  },
};

/**
 * Returns the differentiated slot sequence for 2..6 trailing action choices:
 * - 2 options: Normal + Surprise
 * - 3..6 options: Last option is ALWAYS fixed to Intimate (adapted to intimacyPacing)
 */
export function getTrailingActionChoiceSlots(
  count = 5,
  intimacyPacing: IntimacyPacing = "direct"
): TrailingChoiceSlot[] {
  const clamped = Math.max(2, Math.min(6, Math.round(count || 5)));
  const intimateSlot = SLOT_INTIMATE_BY_PACING[intimacyPacing] || SLOT_INTIMATE_BY_PACING.direct;
  const rawByCount: Record<number, Array<{ tag: string; spec: string }>> = {
    2: [SLOT_NORMAL_1, SLOT_SURPRISE],
    3: [SLOT_NORMAL_1, SLOT_SURPRISE, intimateSlot],
    4: [SLOT_NORMAL_1, SLOT_SURPRISE, SLOT_SUBVERT, intimateSlot],
    5: [SLOT_NORMAL_1, SLOT_NORMAL_2, SLOT_SURPRISE, SLOT_SUBVERT, intimateSlot],
    6: [SLOT_NORMAL_1, SLOT_NORMAL_2, SLOT_SURPRISE, SLOT_SUBVERT, SLOT_MYSTERY, intimateSlot],
  };
  return (rawByCount[clamped] || rawByCount[5]).map((item, i) => ({
    idx: i + 1,
    tag: item.tag,
    spec: item.spec,
  }));
}

/**
 * Builds the built-in trailing action choices output-format directive.
 * Matches `extractTrailingActionChoices` in `regex-pipeline.ts` so every reply ends with
 * 2-6 differentiated clickable one-tap progression options (default 5).
 */
export function buildTrailingActionChoicesDirective(
  enabled: boolean,
  count = 5,
  intimacyPacing: IntimacyPacing = "direct"
): { label: string; content: string } | null {
  if (!enabled) return null;
  const activeSlots = getTrailingActionChoiceSlots(count, intimacyPacing);
  const clamped = activeSlots.length;
  const templateLines = activeSlots
    .map((s) => `**选项 ${s.idx}**：[${s.spec}]`)
    .join("\n");

  const escalationRule =
    clamped >= 3 && (intimacyPacing === "direct" || intimacyPacing === "unfiltered")
      ? `\n- For **选项 ${clamped}** (${activeSlots[clamped - 1].tag}): escalate smoothly relative to what has already happened in recent turns (atmosphere -> physical closeness -> decisive crossing of the line -> deeper sensual progression); never recycle timid "barely brushing fingers" loops once intimacy has started.`
      : "";

  return {
    label: `内置输出格式 · 行动选项（${clamped} 项）`,
    content: `[ATELIER TAVERN — OUTPUT FORMAT: TRAILING ACTION CHOICES (${clamped} OPTIONS)]
At the VERY END of your visible reply (after the story prose and after any status bar, never inside <!-- ... -->), output EXACTLY ${clamped} distinct, mutually different next-step choices for {{user}} using this exact format (skip duplicating if this card already mandates its own numbered choices):
${templateLines}

Rules:
- Strictly differentiate each option's tone and narrative direction according to its bracketed archetype above; never repeat similar actions.
- Keep each option concise (15–55 Chinese chars), concrete, and directly usable as {{user}}'s next action or dialogue.${escalationRule}
- Do NOT add extra commentary or closing remarks after **选项 ${clamped}**.`,
  };
}

export interface ExtractedReplyMemoryDeltas {
  shortTermBeat?: string;
  newAnchors: Array<{
    category: MemoryAnchorCategory;
    fact: string;
    sourceSeq: number;
    pinned: boolean;
  }>;
  resolveKeywords: string[];
}

function parseAnchorCategoryTag(rawTag: string): MemoryAnchorCategory {
  const s = rawTag.trim().toLowerCase();
  if (/物品|道具|线索|item|clue/.test(s)) return "item_clue";
  if (/承诺|伏笔|约定|promise|hook/.test(s)) return "promise_hook";
  if (/习性|关系|体态|身体|称呼|trait|bond/.test(s)) return "trait_bond";
  return "world_state";
}

/**
 * 0-Token local parser: extracts per-step short-term note + +ANCHOR / -ANCHOR deltas
 * from the assistant's <!-- ... --> hidden block right after a reply completes.
 */
export function extractMemoryDeltasFromReply(
  replyText: string,
  msgSeq: number
): ExtractedReplyMemoryDeltas {
  const result: ExtractedReplyMemoryDeltas = {
    newAnchors: [],
    resolveKeywords: [],
  };
  if (!replyText) return result;

  const commentBlocks: string[] = [];
  const commentRe = /<!--([\s\S]*?)-->/g;
  let m: RegExpExecArray | null;
  while ((m = commentRe.exec(replyText)) !== null) {
    if (m[1]) commentBlocks.push(m[1]);
  }
  if (!commentBlocks.length) return result;

  const combined = commentBlocks.join("\n");
  const lines = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    // 1. Short-term step beat: 📝 本步短记：...
    const stepMatch = line.match(/^(?:[-*•]\s*)?(?:📝\s*)?本步短记\s*[:：]\s*(.+)$/);
    if (stepMatch && stepMatch[1]?.trim()) {
      result.shortTermBeat = stepMatch[1].trim().slice(0, 180);
      continue;
    }

    // 2. +ANCHOR[类别]: 事实
    const addMatch = line.match(
      /^(?:[-*•]\s*)?\+ANCHOR\s*(?:\[([^\]]+)\]|【([^】]+)】)?\s*[:：]\s*(.+)$/i
    );
    if (addMatch) {
      const catTag = addMatch[1] || addMatch[2] || "world_state";
      const fact = (addMatch[3] || "").trim();
      if (fact.length >= 4 && !/^(无|暂无|N\/A|none)$/i.test(fact)) {
        result.newAnchors.push({
          category: parseAnchorCategoryTag(catTag),
          fact: fact.slice(0, 140),
          sourceSeq: msgSeq,
          pinned: true,
        });
      }
      continue;
    }

    // 3. -ANCHOR: 关键词
    const delMatch = line.match(/^(?:[-*•]\s*)?-ANCHOR\s*[:：]\s*(.+)$/i);
    if (delMatch) {
      const kw = (delMatch[1] || "").trim();
      if (kw.length >= 2 && !/^(无|暂无|N\/A|none)$/i.test(kw)) {
        result.resolveKeywords.push(kw.slice(0, 80));
      }
    }
  }

  // Fallback for bespoke legacy cards that output STM: [k] [Step N] [...]
  if (!result.shortTermBeat) {
    const stmStepMatches = Array.from(
      combined.matchAll(/\[\d+\]\s*\[Step\s*\d+\]\s*\[([^\]]{6,180})\]/gi)
    );
    if (stmStepMatches.length > 0) {
      const latest = stmStepMatches[stmStepMatches.length - 1];
      if (latest[1]?.trim()) {
        result.shortTermBeat = latest[1].trim();
      }
    }
  }

  return result;
}

/**
 * Pure reducer that merges extracted 0-token deltas into SessionMemoryState with deduplication.
 */
export function mergeReplyMemoryDeltas(
  current: SessionMemoryState,
  deltas: ExtractedReplyMemoryDeltas,
  msgSeq: number,
  makeAnchorId: () => string
): {
  next: SessionMemoryState;
  addedAnchorCount: number;
  resolvedCount: number;
  addedStepBeat: boolean;
} {
  let addedAnchorCount = 0;
  let resolvedCount = 0;
  let addedStepBeat = false;
  const now = Date.now();

  let nextSteps: ShortTermStepNote[] = [...(current.shortTermSteps || [])];
  if (deltas.shortTermBeat) {
    nextSteps = nextSteps.filter((s) => s.seq !== msgSeq);
    nextSteps.push({
      seq: msgSeq,
      summary: deltas.shortTermBeat,
      createdAt: now,
    });
    nextSteps.sort((a, b) => a.seq - b.seq);
    if (nextSteps.length > 40) nextSteps = nextSteps.slice(-40);
    addedStepBeat = true;
  }

  let nextAnchors: MemoryDetailAnchor[] = [...current.anchors];

  // Mark resolved anchors matching -ANCHOR keywords
  if (deltas.resolveKeywords.length > 0) {
    nextAnchors = nextAnchors.map((a) => {
      if (a.resolved) return a;
      const hit = deltas.resolveKeywords.some((kw) =>
        a.fact.toLowerCase().includes(kw.toLowerCase())
      );
      if (hit) {
        resolvedCount++;
        return { ...a, resolved: true };
      }
      return a;
    });
  }

  // Deduplicate and prepend newly extracted +ANCHOR items
  for (const cand of deltas.newAnchors) {
    const norm = cand.fact.replace(/[\s，。、；：！？""''（）()]/g, "").toLowerCase();
    const dup = nextAnchors.some((existing) => {
      if (existing.resolved) return false;
      const oldNorm = existing.fact
        .replace(/[\s，。、；：！？""''（）()]/g, "")
        .toLowerCase();
      return oldNorm === norm || oldNorm.includes(norm) || norm.includes(oldNorm);
    });
    if (!dup) {
      nextAnchors.unshift({
        id: makeAnchorId(),
        category: cand.category,
        fact: cand.fact,
        sourceSeq: cand.sourceSeq,
        pinned: cand.pinned,
        createdAt: now,
      });
      addedAnchorCount++;
    }
  }

  return {
    next: {
      ...current,
      shortTermSteps: nextSteps,
      anchors: nextAnchors,
      updatedAt: now,
    },
    addedAnchorCount,
    resolvedCount,
    addedStepBeat,
  };
}
