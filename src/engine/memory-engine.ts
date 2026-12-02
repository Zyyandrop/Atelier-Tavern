import { makeId } from "../db/database";
import type {
  ApiPreset,
  ChatMessage,
  MemoryAnchorCategory,
  MemoryChapterEntry,
  MemoryDetailAnchor,
  ModelPriceEntry,
  ShortTermStepNote,
  SmallModelHelperConfig,
  TokenUsage,
} from "../types/models";
import { resolveToolUsageWithReconcile, streamChatCompletion } from "./llm-client";
import { stripHiddenForPreview } from "./regex-pipeline";

export {
  MEMORY_ANCHOR_CATEGORIES,
  buildHiddenBlockDirectorDirective,
  buildTrailingActionChoicesDirective,
  getTrailingActionChoiceSlots,
  buildMemoryPromptSection,
  cardHasCustomHiddenDirector,
  createDefaultSessionMemory,
  extractMemoryDeltasFromReply,
  getArchiveCandidateMessages,
  mergeReplyMemoryDeltas,
  normalizeSessionMemory,
  selectActiveWindowMessages,
  type ExtractedReplyMemoryDeltas,
} from "./memory-utils";

/**
 * Resolves the most cost-effective API preset for background incremental memory archiving:
 * prefers the user's configured lightweight small model when ready, otherwise falls back cleanly to activeApiPreset.
 */
export function resolveArchiveApiPreset(
  activeApiPreset: ApiPreset,
  smallModelConfig?: SmallModelHelperConfig | null
): ApiPreset {
  if (!smallModelConfig) return activeApiPreset;

  if (
    smallModelConfig.mode === "local_ollama" &&
    smallModelConfig.localBaseUrl?.trim() &&
    smallModelConfig.localModel?.trim()
  ) {
    return {
      ...activeApiPreset,
      protocol: "openai",
      baseUrl: smallModelConfig.localBaseUrl.trim(),
      apiKey: "",
      model: smallModelConfig.localModel.trim(),
      thinkingEffort: "off",
      enablePromptCaching: false,
    };
  }

  if (
    (smallModelConfig.mode === "openrouter_small" || smallModelConfig.mode === "auto") &&
    activeApiPreset.protocol === "openrouter" &&
    activeApiPreset.apiKey.trim() &&
    smallModelConfig.openRouterSmallModel?.trim()
  ) {
    return {
      ...activeApiPreset,
      model: smallModelConfig.openRouterSmallModel.trim(),
      thinkingEffort: "off",
      enablePromptCaching: false,
    };
  }

  return activeApiPreset;
}

function getMessagePlainText(m: ChatMessage): string {
  const sw = m.swipes[m.activeSwipeIndex] || m.swipes[0];
  const raw = sw?.content || "";
  // Preserve meaningful prose while removing noisy <style> CSS inside <hidden_state>
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normalizeAnchorCategory(raw: unknown): MemoryAnchorCategory {
  const s = String(raw || "").toLowerCase();
  if (s.includes("item") || s.includes("clue") || s.includes("物") || s.includes("线索")) {
    return "item_clue";
  }
  if (s.includes("promise") || s.includes("hook") || s.includes("承") || s.includes("伏笔") || s.includes("约")) {
    return "promise_hook";
  }
  if (s.includes("trait") || s.includes("bond") || s.includes("习") || s.includes("身体") || s.includes("关系")) {
    return "trait_bond";
  }
  return "world_state";
}

function isDuplicateAnchorFact(existing: MemoryDetailAnchor[], newFact: string): boolean {
  const norm = newFact.replace(/[\s，。、；：！？""''（）()]/g, "").toLowerCase();
  if (norm.length < 3) return true;
  return existing.some((a) => {
    if (a.resolved) return false;
    const oldNorm = a.fact.replace(/[\s，。、；：！？""''（）()]/g, "").toLowerCase();
    return oldNorm === norm || oldNorm.includes(norm) || norm.includes(oldNorm);
  });
}

export interface IncrementalArchiveResult {
  chapter: MemoryChapterEntry;
  newAnchors: MemoryDetailAnchor[];
  resolvedAnchorIds: string[];
  usedOfflineFallback: boolean;
  usage?: TokenUsage;
}

/**
 * 0-Token Offline Heuristic Archiver (fallback when no API key is set or user chooses instant offline mode).
 */
export function buildOfflineMemoryArchive(
  batchMessages: ChatMessage[],
  cardName: string,
  personaName: string
): IncrementalArchiveResult {
  const sorted = batchMessages.slice().sort((a, b) => a.seq - b.seq);
  const fromSeq = sorted[0]?.seq ?? 0;
  const toSeq = sorted[sorted.length - 1]?.seq ?? fromSeq;
  const now = Date.now();

  const snippets: string[] = [];
  const anchors: MemoryDetailAnchor[] = [];

  for (const m of sorted) {
    const speaker = m.role === "user" ? personaName : m.speakerName || cardName;
    const clean = stripHiddenForPreview(getMessagePlainText(m)).replace(/\s+/g, " ").trim();
    if (!clean) continue;
    snippets.push(`#${m.seq + 1} ${speaker}：${clean.slice(0, 72)}${clean.length > 72 ? "…" : ""}`);

    // Extract sentences mentioning concrete promises / items / scars / dates as candidate micro-anchors
    const sentences = clean.split(/[。！？\n]+/).map((s) => s.trim()).filter((s) => s.length >= 8 && s.length <= 90);
    for (const s of sentences) {
      if (anchors.length >= 6) break;
      if (/(约定|答应|发誓|明天|今晚|三日后|下次|记住|别忘了|秘密)/.test(s)) {
        if (!isDuplicateAnchorFact(anchors, s)) {
          anchors.push({
            id: makeId("anc"),
            category: "promise_hook",
            fact: s,
            sourceSeq: m.seq,
            pinned: true,
            createdAt: now,
          });
        }
      } else if (/(药瓶|钥匙|信物|玉佩|怀表|暗袋|藏进|递给|收好|伤疤|缺口|伤口|项圈|戒指)/.test(s)) {
        if (!isDuplicateAnchorFact(anchors, s)) {
          anchors.push({
            id: makeId("anc"),
            category: "item_clue",
            fact: s,
            sourceSeq: m.seq,
            pinned: true,
            createdAt: now,
          });
        }
      } else if (/(称呼|改口叫|耳朵|尾巴|敏感|习惯|害怕|讨厌|喜欢)/.test(s)) {
        if (!isDuplicateAnchorFact(anchors, s)) {
          anchors.push({
            id: makeId("anc"),
            category: "trait_bond",
            fact: s,
            sourceSeq: m.seq,
            pinned: false,
            createdAt: now,
          });
        }
      }
    }
  }

  return {
    chapter: {
      id: makeId("ch"),
      fromSeq,
      toSeq,
      title: `离线剧情归档（#${fromSeq + 1}-#${toSeq + 1}）`,
      summary: snippets.slice(0, 8).join("\n"),
      createdAt: now,
    },
    newAnchors: anchors,
    resolvedAnchorIds: [],
    usedOfflineFallback: true,
  };
}

/**
 * AI-powered Incremental Archiver that strictly prevents detail swallowing:
 * - Summarizes ONLY `batchMessages` into a new append-only chapter (never rewrites older chapters!).
 * - Separately mines concrete fragile micro-details into the Detail Anchor Vault.
 */
export async function runIncrementalMemoryArchive(input: {
  apiPreset: ApiPreset;
  modelOverride?: string;
  cardName: string;
  personaName: string;
  batchMessages: ChatMessage[];
  existingAnchors: MemoryDetailAnchor[];
  shortTermSteps?: ShortTermStepNote[];
  priceTable?: ModelPriceEntry[];
  signal?: AbortSignal;
  onProgress?: (chars: number) => void;
}): Promise<IncrementalArchiveResult> {
  const {
    apiPreset,
    modelOverride,
    cardName,
    personaName,
    batchMessages,
    existingAnchors,
    shortTermSteps,
    priceTable,
    signal,
    onProgress,
  } = input;

  const sorted = batchMessages.slice().sort((a, b) => a.seq - b.seq);
  if (!sorted.length) {
    throw new Error("没有需要归档的早期消息");
  }
  const fromSeq = sorted[0].seq;
  const toSeq = sorted[sorted.length - 1].seq;

  const batchStepNotes = (shortTermSteps || [])
    .filter((s) => s.seq >= fromSeq && s.seq <= toSeq)
    .sort((a, b) => a.seq - b.seq);
  const stepNotesPrompt = batchStepNotes.length
    ? `\n\n【本区间逐歩短记参考（1步=1条，供防漏核对）】\n${batchStepNotes
        .map((s) => `- [#${s.seq + 1}] ${s.summary}`)
        .join("\n")}`
    : "";

  const transcript = sorted
    .map((m) => {
      const speaker = m.role === "user" ? `${personaName}(玩家)` : m.speakerName || cardName;
      const body = getMessagePlainText(m).slice(0, 2600);
      return `[#${m.seq + 1} ${speaker}]\n${body}`;
    })
    .join("\n\n---\n\n");

  const activeExisting = existingAnchors.filter((a) => !a.resolved);
  const existingAnchorPrompt = activeExisting.length
    ? activeExisting.map((a) => `- (${a.id}) [${a.category}] ${a.fact}`).join("\n")
    : "（暂无已有锚点）";

  const systemPrompt = `你是长篇 Furry 叙事 RPG 的「无损记忆归档员」。你的核心使命是解决传统总结“吞掉小细节”的顽疾。
你必须严格遵守以下铁律：
1. 本次只归档给定区间的增量剧情（第 ${fromSeq + 1} 楼至第 ${toSeq + 1} 楼），输出一个独立章节，绝不改写更早章节。
2. 【反吞细节铁律】凡是容易在总结中被抹平的小细节（具体物品名/藏匿位置、精确时间地点约定、人物暗伤/耳尾习性/改口称呼、未解伏笔与暗线线索），必须单独提取为具体、带专有名词的原子事实放进 new_anchors，严禁笼统写成“收好了东西”“聊了聊过去”！
3. 已有锚点仅当本批剧情明确证明其已完成/消耗/失效时，才将其 id 放入 resolved_anchor_ids；不确定时宁可保留不删。
4. 只输出严格合法的 JSON，不要输出任何额外解释文字。

JSON 格式：
{
  "title": "6-14字本段章节小标题",
  "summary": "180-360字高密度中文剧情纪要，保留因果、关键对话与场景转换",
  "relationship_delta": "一句话概括本段角色间信任/情感/称呼变化（无变化可留空）",
  "new_anchors": [
    {
      "category": "item_clue | promise_hook | trait_bond | world_state",
      "fact": "一条精确、不可再被模糊化的小细节事实（12-65字）",
      "source_seq": 3,
      "pinned": true
    }
  ],
  "resolved_anchor_ids": []
}`;

  const userPrompt = `【已有活跃细节锚点（勿重复提取，仅在明确失效时填入 resolved_anchor_ids）】
${existingAnchorPrompt}${stepNotesPrompt}

【本次待归档对话原文（第 ${fromSeq + 1}-${toSeq + 1} 楼）】
${transcript}`;

  const effectivePreset: ApiPreset = {
    ...apiPreset,
    model: modelOverride || apiPreset.model,
    maxTokens: Math.max(2048, Math.min(4096, apiPreset.maxTokens || 4096)),
    thinkingEffort: "off",
    temperature: 0.25,
    enablePromptCaching: false,
  };

  let acc = "";
  const result = await streamChatCompletion(
    effectivePreset,
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    {
      onDelta: (d) => {
        acc += d;
        onProgress?.(acc.length);
      },
      onThinkingDelta: () => {},
    },
    signal,
    { priceTable }
  );

  const usage = await resolveToolUsageWithReconcile(
    effectivePreset,
    result,
    priceTable,
    `${systemPrompt}\n${userPrompt}`
  );

  const parsed = extractJsonObject(result.content || acc);
  const now = Date.now();

  if (!parsed || typeof parsed.summary !== "string" || !parsed.summary.trim()) {
    // Graceful fallback so user never loses work
    return {
      ...buildOfflineMemoryArchive(sorted, cardName, personaName),
      usage,
    };
  }

  const chapter: MemoryChapterEntry = {
    id: makeId("ch"),
    fromSeq,
    toSeq,
    title: String(parsed.title || `第 ${fromSeq + 1}-${toSeq + 1} 楼归档`).trim().slice(0, 32),
    summary: String(parsed.summary).trim(),
    relationshipDelta:
      typeof parsed.relationship_delta === "string"
        ? parsed.relationship_delta.trim()
        : undefined,
    createdAt: now,
  };

  const rawNewAnchors = Array.isArray(parsed.new_anchors) ? parsed.new_anchors : [];
  const newAnchors: MemoryDetailAnchor[] = [];
  const allKnown = [...existingAnchors];

  for (const item of rawNewAnchors) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const fact = String(obj.fact || "").trim();
    if (!fact || isDuplicateAnchorFact(allKnown, fact)) continue;
    const rawSeq = Number(obj.source_seq);
    const sourceSeq =
      Number.isFinite(rawSeq) && rawSeq >= 1
        ? Math.max(fromSeq, Math.min(toSeq, Math.round(rawSeq) - 1))
        : toSeq;
    const anchor: MemoryDetailAnchor = {
      id: makeId("anc"),
      category: normalizeAnchorCategory(obj.category),
      fact: fact.slice(0, 140),
      sourceSeq,
      pinned: obj.pinned !== false,
      createdAt: now,
    };
    newAnchors.push(anchor);
    allKnown.push(anchor);
  }

  const validExistingIds = new Set(activeExisting.map((a) => a.id));
  const resolvedAnchorIds = Array.isArray(parsed.resolved_anchor_ids)
    ? parsed.resolved_anchor_ids
        .map((id) => String(id).trim())
        .filter((id) => validExistingIds.has(id))
    : [];

  return {
    chapter,
    newAnchors,
    resolvedAnchorIds,
    usedOfflineFallback: false,
    usage,
  };
}
