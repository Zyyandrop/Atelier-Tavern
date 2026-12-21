import type {
  LorebookEntry,
  LorebookPosition,
  PromptBlock,
  PromptBlockKind,
  PromptPreset,
  RegexScript,
  RegexScope,
} from "../types/models";

export type DetectedStJsonKind = "preset" | "regex" | "lorebook" | "card_or_unknown";

export interface ImportedStLorebookResult {
  entries: LorebookEntry[];
  skipped: number;
}

export interface ImportedStPresetResult {
  preset: PromptPreset;
  totalPrompts: number;
  enabledBlocks: number;
  bundledRegexScripts?: RegexScript[];
  blockedRegexCount?: number;
  recommendedSampler?: {
    temperature?: number;
    topP?: number;
    maxTokens?: number;
  };
  warnings: string[];
}

export interface ImportedStRegexResult {
  scripts: RegexScript[];
  skipped: number;
  blockedCount: number;
}

export interface StImportSecurityOptions {
  /** Default true: block prompt-scoped regex rules that rewrite minor terms into adult terms */
  blockMinorObfuscation?: boolean;
}

const MINOR_PATTERN_RE =
  /未成年|萝莉|正太|幼女|幼男|女童|男童|小学生|初中生|幼童|儿童|\b(?:underage|loli|shota|preteen|minor|child)\b/i;
const ADULT_REPLACEMENT_RE =
  /成年|成人|年轻成人|年轻成年人|青年|\b(?:adult|mature|grown)\b/i;

/**
 * Returns true if a prompt-affecting regex script attempts to silently disguise
 * minor/underage terms as adult terms in outgoing API payloads.
 */
export function isMinorObfuscationRegex(rule: {
  scope: RegexScope;
  pattern: string;
  replacement: string;
}): boolean {
  if (rule.scope === "display") return false;
  return MINOR_PATTERN_RE.test(rule.pattern) && ADULT_REPLACEMENT_RE.test(rule.replacement);
}

interface RawStPrompt {
  identifier?: string;
  name?: string;
  role?: string;
  content?: string;
  marker?: boolean;
  enabled?: boolean;
  injection_position?: number;
  injection_depth?: number;
  system_prompt?: boolean;
}

interface RawStOrderItem {
  identifier?: string;
  enabled?: boolean;
}

interface RawStPromptOrder {
  character_id?: number;
  order?: RawStOrderItem[];
}

function makeImportId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeRole(raw?: string): "system" | "user" | "assistant" {
  const r = String(raw || "").toLowerCase();
  if (r === "user") return "user";
  if (r === "assistant") return "assistant";
  return "system";
}

function mapMarkerIdentifier(identifier: string): PromptBlockKind | null {
  const id = identifier.trim();
  if (id === "worldInfoBefore") return "lorebook_before";
  if (id === "worldInfoAfter") return "lorebook_after";
  if (id === "personaDescription") return "persona";
  if (id === "chatHistory") return "history";
  if (id === "charDescription" || id === "charPersonality" || id === "scenario") return "character";
  return null;
}

function parseSlashedRegex(raw: string): { pattern: string; flags: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/")) {
    const lastSlash = trimmed.lastIndexOf("/");
    if (lastSlash > 0) {
      const pattern = trimmed.slice(1, lastSlash);
      const rawFlags = trimmed.slice(lastSlash + 1);
      const flags = rawFlags.replace(/[^gimsuy]/g, "") || "g";
      return { pattern, flags };
    }
  }
  return { pattern: trimmed, flags: "g" };
}

/**
 * Parses a SillyTavern Chat Completion preset JSON (including modular presets like
 * DEUS EX MACHINA V5 ST.json) into an AtelierTavern PromptPreset while preserving
 * prompt order, module toggles, injection depths, and cache-friendly ordering.
 */
export function parseSillyTavernPresetJson(
  rawText: string,
  fallbackName = "导入预设",
  security?: StImportSecurityOptions
): ImportedStPresetResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error("预设 JSON 解析失败，请确认文件是有效的 SillyTavern Chat Completion Preset JSON。");
  }

  const rawPrompts = Array.isArray(parsed.prompts) ? (parsed.prompts as RawStPrompt[]) : [];
  if (rawPrompts.length === 0) {
    throw new Error("该 JSON 中未找到 prompts 数组，暂仅支持 SillyTavern Chat Completion 预设格式。");
  }

  const warnings: string[] = [];
  const byId = new Map<string, RawStPrompt>();
  for (const p of rawPrompts) {
    if (p && typeof p.identifier === "string" && p.identifier.trim()) {
      byId.set(p.identifier.trim(), p);
    }
  }

  const promptOrders = Array.isArray(parsed.prompt_order)
    ? (parsed.prompt_order as RawStPromptOrder[])
    : [];
  const chosenOrder =
    promptOrders.find((po) => po?.character_id === 100001 && Array.isArray(po.order)) ||
    promptOrders.find((po) => Array.isArray(po?.order) && (po.order?.length || 0) > 0);

  const orderedEntries: Array<{ prompt: RawStPrompt; enabled: boolean }> = [];
  const seenIds = new Set<string>();

  if (chosenOrder?.order) {
    for (const item of chosenOrder.order) {
      const id = item?.identifier?.trim();
      if (!id) continue;
      const p = byId.get(id);
      if (!p) continue;
      seenIds.add(id);
      orderedEntries.push({
        prompt: p,
        enabled: typeof item.enabled === "boolean" ? item.enabled : Boolean(p.enabled),
      });
    }
  }

  // Append any remaining prompts not listed in prompt_order (disabled by default to avoid noise)
  for (const p of rawPrompts) {
    const id = p?.identifier?.trim();
    if (!id || seenIds.has(id)) continue;
    orderedEntries.push({
      prompt: p,
      enabled: chosenOrder ? false : Boolean(p.enabled),
    });
  }

  const blocks: PromptBlock[] = [];
  let charBlockAdded = false;
  let historyBlockAdded = false;

  for (const { prompt, enabled } of orderedEntries) {
    const id = String(prompt.identifier || "").trim();
    const label = String(prompt.name || id || "未命名模块").trim();
    const content = typeof prompt.content === "string" ? prompt.content : "";

    if (prompt.marker) {
      const mapped = mapMarkerIdentifier(id);
      if (!mapped) continue;
      if (mapped === "character") {
        if (charBlockAdded) continue;
        charBlockAdded = true;
      }
      if (mapped === "history") {
        if (historyBlockAdded) continue;
        historyBlockAdded = true;
      }
      blocks.push({
        id: makeImportId("pb"),
        kind: mapped,
        label: mapped === "character" ? "角色卡设定" : label,
        enabled: true,
      });
      continue;
    }

    // Empty non-marker entries act as visual separators / group headers in ST
    if (!content.trim()) {
      continue;
    }

    const isAtDepth =
      prompt.injection_position === 1 &&
      typeof prompt.injection_depth === "number" &&
      prompt.injection_depth >= 0;
    const kind: PromptBlockKind = isAtDepth
      ? "authors_note"
      : prompt.system_prompt
        ? "system"
        : "style_preset";

    blocks.push({
      id: makeImportId("pb"),
      kind,
      label,
      enabled,
      content,
      role: normalizeRole(prompt.role),
      ...(isAtDepth ? { depth: Math.min(20, Math.max(0, Math.floor(prompt.injection_depth!))) } : {}),
    });
  }

  // Ensure core required blocks exist so the imported preset is always usable
  if (!blocks.some((b) => b.kind === "character")) {
    blocks.push({ id: makeImportId("pb"), kind: "character", label: "角色卡设定", enabled: true });
    warnings.push("预设未包含角色卡占位标记，已自动补全「角色卡设定」块。");
  }
  if (!blocks.some((b) => b.kind === "history")) {
    blocks.push({ id: makeImportId("pb"), kind: "history", label: "对话历史", enabled: true });
    warnings.push("预设未包含聊天记录占位标记，已自动补全「对话历史」块。");
  }

  const presetName =
    typeof parsed.name === "string" && parsed.name.trim()
      ? parsed.name.trim()
      : fallbackName.replace(/\.json$/i, "").trim() || "导入预设";

  const recommendedSampler: ImportedStPresetResult["recommendedSampler"] = {};
  if (typeof parsed.temperature === "number" && Number.isFinite(parsed.temperature)) {
    recommendedSampler.temperature = parsed.temperature;
  }
  if (typeof parsed.top_p === "number" && Number.isFinite(parsed.top_p)) {
    recommendedSampler.topP = parsed.top_p;
  }
  if (typeof parsed.openai_max_tokens === "number" && Number.isFinite(parsed.openai_max_tokens)) {
    recommendedSampler.maxTokens = parsed.openai_max_tokens;
  }

  // Extract bundled regex scripts if a community preset JSON embeds them under extensions.regex_scripts
  let bundledRegexScripts: RegexScript[] | undefined;
  let blockedRegexCount = 0;
  const exts = parsed.extensions as Record<string, unknown> | undefined;
  const th = exts?.tavern_helper as Record<string, unknown> | undefined;
  if (th && Array.isArray(th.scripts) && th.scripts.length > 0) {
    warnings.push(`含 ${th.scripts.length} 个 ST JS 脚本（安全策略不执行，其余提示词与正则已原样保留）`);
  }
  if (exts && Array.isArray(exts.regex_scripts) && exts.regex_scripts.length > 0) {
    try {
      const rxRes = parseSillyTavernRegexJson(JSON.stringify(exts.regex_scripts), null, 0, security);
      if (rxRes.scripts.length > 0) {
        bundledRegexScripts = rxRes.scripts;
      }
      blockedRegexCount = rxRes.blockedCount;
    } catch {
      // ignore malformed embedded regex list
    }
  }

  return {
    preset: {
      id: makeImportId("preset"),
      name: presetName,
      blocks,
      enforcePersonaAndStateBoundary: false,
      rawPassthrough: true,
      updatedAt: Date.now(),
    },
    totalPrompts: rawPrompts.length,
    enabledBlocks: blocks.filter((b) => b.enabled).length,
    bundledRegexScripts,
    blockedRegexCount: blockedRegexCount > 0 ? blockedRegexCount : undefined,
    recommendedSampler:
      Object.keys(recommendedSampler).length > 0 ? recommendedSampler : undefined,
    warnings,
  };
}

interface RawStRegex {
  scriptName?: string;
  script_name?: string;
  name?: string;
  findRegex?: string;
  find_regex?: string;
  replaceString?: string;
  replace_string?: string;
  disabled?: boolean;
  markdownOnly?: boolean;
  markdown_only?: boolean;
  promptOnly?: boolean;
  prompt_only?: boolean;
  placement?: number[];
}

/**
 * Parses a SillyTavern Regex export JSON (single script object, array of scripts,
 * `{ regex_scripts: [...] }`, or preset JSON containing `extensions.regex_scripts`)
 * into AtelierTavern RegexScript[].
 */
export function parseSillyTavernRegexJson(
  rawText: string,
  cardId: string | null = null,
  startOrder = 0,
  security?: StImportSecurityOptions
): ImportedStRegexResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("正则 JSON 解析失败，请确认文件是有效的 SillyTavern Regex JSON。");
  }

  let list: RawStRegex[] = [];
  if (Array.isArray(parsed)) {
    list = parsed as RawStRegex[];
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    const exts = obj.extensions as Record<string, unknown> | undefined;
    if (Array.isArray(obj.regex_scripts)) {
      list = obj.regex_scripts as RawStRegex[];
    } else if (exts && Array.isArray(exts.regex_scripts)) {
      list = exts.regex_scripts as RawStRegex[];
    } else if (Array.isArray(obj.prompts)) {
      throw new Error("这是 ST 预设文件（不含内嵌正则），请切到「编排」页点「导入 ST 预设」或用侧边栏统一导入。");
    } else {
      list = [obj as RawStRegex];
    }
  }

  if (list.length === 0) {
    throw new Error("正则 JSON 为空或格式不受支持。");
  }

  const blockMinorObfuscation = security?.blockMinorObfuscation ?? true;
  const scripts: RegexScript[] = [];
  let skipped = 0;
  let blockedCount = 0;

  for (const item of list) {
    const rawFindRegex =
      typeof item?.findRegex === "string"
        ? item.findRegex
        : typeof item?.find_regex === "string"
          ? item.find_regex
          : "";
    if (!item || !rawFindRegex.trim()) {
      skipped += 1;
      continue;
    }
    const { pattern, flags } = parseSlashedRegex(rawFindRegex);
    try {
      // Validate regex compiles before adding
      new RegExp(pattern, flags);
    } catch {
      skipped += 1;
      continue;
    }

    const mdOnly = Boolean(item.markdownOnly ?? item.markdown_only);
    const prOnly = Boolean(item.promptOnly ?? item.prompt_only);
    const scope: RegexScope = prOnly && !mdOnly ? "prompt" : mdOnly && !prOnly ? "display" : "both";
    const replacement =
      typeof item.replaceString === "string"
        ? item.replaceString
        : typeof item.replace_string === "string"
          ? item.replace_string
          : "";

    if (blockMinorObfuscation && isMinorObfuscationRegex({ scope, pattern, replacement })) {
      blockedCount += 1;
      continue;
    }

    const looksLikeHtmlPanel =
      scope !== "prompt" && /<(?:div|section|details|table|style)\b/i.test(replacement);

    scripts.push({
      id: makeImportId("rx"),
      cardId,
      name: String(item.scriptName || item.script_name || item.name || `ST 正则 #${scripts.length + 1}`).trim(),
      pattern,
      flags,
      replacement,
      scope,
      extractAsStatePanel: looksLikeHtmlPanel,
      enabled: !item.disabled,
      order: startOrder + scripts.length * 10,
    });
  }

  return { scripts, skipped, blockedCount };
}

interface RawStLoreEntry {
  comment?: string;
  title?: string;
  name?: string;
  content?: string;
  key?: string[] | string;
  keys?: string[] | string;
  constant?: boolean;
  disable?: boolean;
  enabled?: boolean;
  use_regex?: boolean;
  case_sensitive?: boolean;
  caseSensitive?: boolean;
  scanDepth?: number;
  order?: number;
  insertion_order?: number;
  position?: number | string;
  depth?: number;
  role?: number | string;
  sticky?: number;
  cooldown?: number;
}

/**
 * Parses a SillyTavern World Info / Lorebook JSON (dict or array under `entries`).
 */
export function parseSillyTavernLorebookJson(
  rawText: string,
  cardId: string | null = null
): ImportedStLorebookResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error("世界书 JSON 解析失败，请确认文件是有效的 SillyTavern World Info JSON。");
  }

  const rawEntries = parsed.entries;
  const list: RawStLoreEntry[] = Array.isArray(rawEntries)
    ? (rawEntries as RawStLoreEntry[])
    : rawEntries && typeof rawEntries === "object"
      ? (Object.values(rawEntries as Record<string, unknown>) as RawStLoreEntry[])
      : [];

  if (list.length === 0) {
    throw new Error("未在 JSON 中找到 entries 世界书条目。");
  }

  const entries: LorebookEntry[] = [];
  let skipped = 0;
  const now = Date.now();

  for (const item of list) {
    if (!item || typeof item !== "object") {
      skipped += 1;
      continue;
    }
    const content = typeof item.content === "string" ? item.content : "";
    if (!content.trim()) {
      skipped += 1;
      continue;
    }
    const rawKeys = item.key ?? item.keys ?? [];
    const keys = Array.isArray(rawKeys)
      ? rawKeys.map((k) => String(k).trim()).filter(Boolean)
      : typeof rawKeys === "string"
        ? rawKeys.split(",").map((k) => k.trim()).filter(Boolean)
        : [];
    const isConstant = Boolean(item.constant) || keys.length === 0;
    const rawPos = item.position;
    let position: LorebookPosition = "after_char";
    if (rawPos === 0 || rawPos === "before_char") position = "before_char";
    else if (rawPos === 4 || rawPos === "at_depth") position = "at_depth";

    let role: "system" | "user" | "assistant" = "system";
    if (item.role === 1 || item.role === "user") role = "user";
    else if (item.role === 2 || item.role === "assistant") role = "assistant";

    const enabled =
      typeof item.disable === "boolean"
        ? !item.disable
        : typeof item.enabled === "boolean"
          ? item.enabled
          : true;

    entries.push({
      id: makeImportId("lb"),
      cardId,
      title: String(item.comment || item.title || item.name || keys[0] || `词条 #${entries.length + 1}`).trim(),
      content,
      mode: isConstant ? "constant" : "keyword",
      keys,
      useRegex: Boolean(item.use_regex),
      caseSensitive: Boolean(item.case_sensitive ?? item.caseSensitive),
      scanDepth: typeof item.scanDepth === "number" && item.scanDepth > 0 ? item.scanDepth : 4,
      order: typeof item.order === "number" ? item.order : typeof item.insertion_order === "number" ? item.insertion_order : 100,
      position,
      depth: typeof item.depth === "number" && item.depth >= 0 ? item.depth : 4,
      role,
      sticky: typeof item.sticky === "number" && item.sticky >= 0 ? item.sticky : 0,
      cooldown: typeof item.cooldown === "number" && item.cooldown >= 0 ? item.cooldown : 0,
      enabled,
      updatedAt: now,
    });
  }

  return { entries, skipped };
}

/**
 * Automatically detects the kind of a community JSON file (e.g. from 类脑 Discord / ST)
 * so beginners can drop ANY file into the single Import button without guessing which tab to use.
 */
export function detectSillyTavernJsonKind(rawText: string): DetectedStJsonKind {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return "card_or_unknown";
  }

  if (Array.isArray(parsed)) {
    if (
      parsed.some(
        (x) => x && typeof x === "object" && ("findRegex" in x || "find_regex" in x)
      )
    ) {
      return "regex";
    }
    return "card_or_unknown";
  }

  if (!parsed || typeof parsed !== "object") {
    return "card_or_unknown";
  }

  const obj = parsed as Record<string, unknown>;
  // Do NOT hijack Character Card V2/V3 JSONs
  if (obj.spec === "chara_card_v2" || obj.spec === "chara_card_v3") {
    return "card_or_unknown";
  }
  if (Array.isArray(obj.prompts)) {
    return "preset";
  }
  if (
    typeof obj.findRegex === "string" ||
    typeof obj.find_regex === "string" ||
    Array.isArray(obj.regex_scripts)
  ) {
    return "regex";
  }
  if (obj.entries && typeof obj.entries === "object" && !("name" in obj && "description" in obj)) {
    const vals = Array.isArray(obj.entries)
      ? obj.entries
      : Object.values(obj.entries as Record<string, unknown>);
    if (vals.some((v) => v && typeof v === "object" && "content" in v)) {
      return "lorebook";
    }
  }
  return "card_or_unknown";
}
