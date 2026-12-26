/**
 * Regex scripts, with the behaviour of SillyTavern.
 *
 * Ported from SillyTavern `public/scripts/extensions/regex/engine.js` and
 * `public/scripts/utils.js` (release 591f1ebe), AGPL-3.0, © SillyTavern contributors.
 * `regexFromString` there comes from https://github.com/IonicaBizau/regex-parser.js (MIT).
 * Changes: TypeScript, state passed in instead of read from globals, group chats
 * collect the scripts of every card in the room, and the minor-term guard.
 */
import type { RegexScript, StRegexScript } from "../types/models";

export const REGEX_PLACEMENT = {
  USER_INPUT: 1,
  AI_OUTPUT: 2,
  SLASH_COMMAND: 3,
  WORLD_INFO: 5,
  REASONING: 6,
} as const;
export type RegexPlacement = (typeof REGEX_PLACEMENT)[keyof typeof REGEX_PLACEMENT];

/** Placements SillyTavern no longer writes, but old files still carry. */
const LEGACY_MD_DISPLAY = 0;
const LEGACY_SEND_AS = 4;

export const SUBSTITUTE_FIND_REGEX = { NONE: 0, RAW: 1, ESCAPED: 2 } as const;

export type RegexScriptType = "global" | "preset" | "scoped";
/** ORDER MATTERS: this is the order in which the groups run. */
export const REGEX_SCRIPT_TYPES: readonly RegexScriptType[] = ["global", "preset", "scoped"];

/** Replaces `{{macros}}`. `characterOverride` stands in for `{{char}}`. */
export type SubstituteParams = (text: string, characterOverride?: string) => string;

export interface RegexRunParams {
  characterOverride?: string;
  isMarkdown?: boolean;
  isPrompt?: boolean;
  isEdit?: boolean;
  /** 0 = last message, 1 = the one before it. -1 = the message being continued. */
  depth?: number | null;
}

/** Turns `/pattern/flags` or a bare pattern into a RegExp, exactly as SillyTavern does. */
export function regexFromString(input: string): RegExp | undefined {
  try {
    const m = input.match(/(\/?)(.+)\1([a-z]*)/i);
    if (!m) return undefined;
    if (m[3] && !/^(?!.*?(.).*?\1)[gmixXsuUAJ]+$/.test(m[3])) return RegExp(input);
    return new RegExp(m[2], m[3]);
  } catch {
    return undefined;
  }
}

const CACHE_LIMIT = 1000;
const cache = new Map<string, RegExp>();

function cachedRegex(source: string): RegExp | undefined {
  let regex = cache.get(source);
  if (regex) {
    cache.delete(source);
  } else {
    regex = regexFromString(source);
    if (!regex) return undefined;
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  }
  cache.set(source, regex);
  if (regex.global || regex.sticky) regex.lastIndex = 0;
  return regex;
}

const ESCAPES: Record<string, string> = {
  "\n": "\\n", "\r": "\\r", "\t": "\\t", "\v": "\\v", "\f": "\\f", "\0": "\\0",
};

/** Escapes the value of a macro so it matches literally inside a pattern. */
export function escapeForRegex(value: string): string {
  return value.replace(/[\n\r\t\v\f\0.^$*+?{}[\]\\/|()]/g, (s) => ESCAPES[s] ?? "\\" + s);
}

const MINOR_TERM =
  /未成年|萝莉|正太|幼女|幼男|女童|男童|小学生|初中生|幼童|儿童|\b(?:underage|loli|shota|preteen|minor|child)\b/i;
const ADULT_TERM = /成年|成人|年轻成人|年轻成年人|青年|\b(?:adult|mature|grown)\b/i;

/** True when a script changes only what is shown, never what is stored or sent. */
export function isDisplayOnly(script: Pick<StRegexScript, "markdownOnly" | "promptOnly">): boolean {
  return script.markdownOnly && !script.promptOnly;
}

/**
 * True for a script that would pass a minor off as an adult in what is stored or
 * sent to the model. Such a script is refused on import and never runs. There is
 * no setting for this.
 */
export function isMinorObfuscationRegex(
  script: Pick<StRegexScript, "findRegex" | "replaceString" | "markdownOnly" | "promptOnly">
): boolean {
  if (isDisplayOnly(script)) return false;
  // "未成年" itself contains "成年": look for the adult term outside of it.
  const replacement = script.replaceString.replace(/未成年/g, "");
  return MINOR_TERM.test(script.findRegex) && ADULT_TERM.test(replacement);
}

function filterString(
  text: string,
  trimStrings: string[],
  substitute: SubstituteParams,
  characterOverride?: string
): string {
  return trimStrings.reduce((out, trim) => {
    const needle = substitute(trim, characterOverride);
    return needle ? out.replaceAll(needle, "") : out;
  }, text);
}

/** The pattern of a script as it runs, with its macros filled in. Undefined when it is no valid one. */
export function compileRegexScript(
  script: Pick<StRegexScript, "findRegex" | "substituteRegex">,
  substitute: SubstituteParams = (s) => s
): RegExp | undefined {
  let source = script.findRegex;
  if (Number(script.substituteRegex) === SUBSTITUTE_FIND_REGEX.RAW) {
    source = substitute(source);
  } else if (Number(script.substituteRegex) === SUBSTITUTE_FIND_REGEX.ESCAPED) {
    source = source.replace(/\{\{[^{}]+\}\}/g, (macro) => {
      const value = substitute(macro);
      return value === macro ? macro : escapeForRegex(value);
    });
  }
  return source ? cachedRegex(source) : undefined;
}

/** One place where a script put something else, for the debugger. */
export interface RegexReplacement {
  at: number;
  match: string;
  result: string;
  /** What `{{match}}`, `$1` and `$<name>` brought over from the match, in order */
  kept: string[];
}

/** Runs one script on a text, whatever its placement. */
export function runRegexScript(
  script: StRegexScript,
  text: string,
  substitute: SubstituteParams = (s) => s,
  characterOverride?: string,
  observe?: (replacement: RegexReplacement) => void
): string {
  if (script.disabled || !script.findRegex || !text) return text;
  if (isMinorObfuscationRegex(script)) return text;
  const regex = compileRegexScript(script, substitute);
  if (!regex) return text;

  return text.replace(regex, (...args: unknown[]) => {
    const pattern = script.replaceString.replace(/{{match}}/gi, "$0");
    const last = args[args.length - 1];
    const groups = last && typeof last === "object" ? (last as Record<string, string>) : undefined;
    // Arguments: match, groups…, offset, whole text, [named groups].
    const groupCount = args.length - (groups ? 3 : 2);
    const kept: string[] = [];
    const filled = pattern.replace(/\$(\d+)|\$<([^>]+)>/g, (_all, num?: string, name?: string) => {
      const value = num
        ? Number(num) < groupCount ? (args[Number(num)] as string | undefined) : undefined
        : groups?.[name as string];
      const inserted = value ? filterString(value, script.trimStrings, substitute, characterOverride) : "";
      if (inserted) kept.push(inserted);
      return inserted;
    });
    const result = substitute(filled);
    observe?.({ at: args[groupCount] as number, match: args[0] as string, result, kept });
    return result;
  });
}

function appliesTo(script: StRegexScript, placement: RegexPlacement, params: RegexRunParams): boolean {
  const { isMarkdown, isPrompt, isEdit, depth } = params;
  const applies =
    (script.markdownOnly && isMarkdown) ||
    (script.promptOnly && isPrompt) ||
    // Neither "only": the stored text itself was changed, so display and prompt already have it.
    (!script.markdownOnly && !script.promptOnly && !isMarkdown && !isPrompt);
  if (!applies) return false;
  if (isEdit && !script.runOnEdit) return false;
  if (typeof depth === "number") {
    const { minDepth, maxDepth } = script;
    if (minDepth !== null && minDepth >= -1 && depth < minDepth) return false;
    if (maxDepth !== null && maxDepth >= 0 && depth > maxDepth) return false;
  }
  return script.placement.includes(placement);
}

/** Runs every script that applies to a text of this placement, in order. */
export function getRegexedString<T extends StRegexScript>(
  text: string,
  placement: RegexPlacement,
  scripts: readonly T[],
  substitute: SubstituteParams = (s) => s,
  params: RegexRunParams = {},
  /** Runs a script in place of the engine. Return undefined to leave it to the engine. */
  intercept?: (script: T, text: string) => string | undefined
): string {
  if (!text) return text;
  let out = text;
  for (const script of scripts) {
    if (script.disabled || !appliesTo(script, placement, params)) continue;
    out =
      intercept?.(script, out) ??
      runRegexScript(script, out, substitute, params.characterOverride);
  }
  return out;
}

export function regexScriptType(script: Pick<RegexScript, "cardId" | "presetId">): RegexScriptType {
  return script.cardId ? "scoped" : script.presetId ? "preset" : "global";
}

export interface RegexScope {
  cardIds: ReadonlySet<string>;
  presetId?: string | null;
  /** Cards and presets whose own scripts the player allowed. */
  allowed: ReadonlySet<string>;
}

/** The scripts in force: global, then the preset's, then those of the cards. */
export function selectActiveScripts(all: readonly RegexScript[], scope: RegexScope): RegexScript[] {
  const byOrder = [...all].sort((a, b) => a.order - b.order);
  return REGEX_SCRIPT_TYPES.flatMap((type) =>
    byOrder.filter((script) => {
      if (regexScriptType(script) !== type) return false;
      if (type === "global") return true;
      if (type === "preset") {
        return script.presetId === scope.presetId && scope.allowed.has(script.presetId as string);
      }
      return scope.cardIds.has(script.cardId as string) && scope.allowed.has(script.cardId as string);
    })
  );
}

function depthOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Reads the fields of a script from a SillyTavern file, old spellings included. */
export function readStRegexScript(raw: Record<string, unknown>, fallbackName: string): StRegexScript {
  const pick = (...keys: string[]) => keys.map((k) => raw[k]).find((v) => v !== undefined);
  let placement = Array.isArray(raw.placement)
    ? raw.placement.map(Number).filter((n) => Number.isInteger(n))
    : [];
  let markdownOnly = Boolean(pick("markdownOnly", "markdown_only"));
  let promptOnly = Boolean(pick("promptOnly", "prompt_only"));

  if (!Array.isArray(raw.placement)) {
    placement = [REGEX_PLACEMENT.USER_INPUT, REGEX_PLACEMENT.AI_OUTPUT];
  }
  if (placement.includes(LEGACY_MD_DISPLAY)) {
    placement =
      placement.length === 1
        ? Object.values(REGEX_PLACEMENT)
        : placement.filter((p) => p !== LEGACY_MD_DISPLAY);
    markdownOnly = true;
    promptOnly = true;
  }
  if (placement.includes(LEGACY_SEND_AS)) {
    placement =
      placement.length === 1
        ? [REGEX_PLACEMENT.SLASH_COMMAND]
        : placement.filter((p) => p !== LEGACY_SEND_AS);
  }

  const trim = pick("trimStrings", "trim_strings");
  const mode = Number(pick("substituteRegex", "substitute_regex") ?? 0);
  return {
    scriptName: String(pick("scriptName", "script_name", "name") || fallbackName).trim(),
    findRegex: String(pick("findRegex", "find_regex") ?? ""),
    replaceString: String(pick("replaceString", "replace_string") ?? ""),
    trimStrings: Array.isArray(trim) ? trim.map(String).filter(Boolean) : [],
    placement: [...new Set(placement)],
    disabled: Boolean(raw.disabled),
    markdownOnly,
    promptOnly,
    runOnEdit: Boolean(pick("runOnEdit", "run_on_edit")),
    substituteRegex: mode === 1 || mode === 2 ? mode : 0,
    minDepth: depthOf(pick("minDepth", "min_depth")),
    maxDepth: depthOf(pick("maxDepth", "max_depth")),
  };
}

/** The script as SillyTavern stores it, for export. Our own field goes along when it is used. */
export function toStRegexScript(
  script: RegexScript
): StRegexScript & Pick<RegexScript, "id" | "extractAsStatePanel"> {
  return {
    id: script.id,
    scriptName: script.scriptName,
    findRegex: script.findRegex,
    replaceString: script.replaceString,
    trimStrings: script.trimStrings,
    placement: script.placement,
    disabled: script.disabled,
    markdownOnly: script.markdownOnly,
    promptOnly: script.promptOnly,
    runOnEdit: script.runOnEdit,
    substituteRegex: script.substituteRegex,
    minDepth: script.minDepth,
    maxDepth: script.maxDepth,
    ...(script.extractAsStatePanel ? { extractAsStatePanel: true } : {}),
  };
}

/** How Atelier Tavern 3 stored a script. Still found in backups and protected cards. */
export interface LegacyRegexScript {
  id: string;
  cardId: string | null;
  name: string;
  pattern: string;
  flags: string;
  replacement: string;
  scope: "display" | "prompt" | "both";
  extractAsStatePanel?: boolean;
  enabled: boolean;
  order: number;
}

export function isLegacyRegexScript(raw: object): raw is LegacyRegexScript {
  return !("findRegex" in raw) && "pattern" in raw;
}

/**
 * Brings a script of version 3 into the new form without changing what it does:
 * it never touched the stored text, showed its effect on replies only, and
 * worked on both sides of the conversation when sending.
 */
export function upgradeRegexScript(raw: RegexScript | LegacyRegexScript): RegexScript {
  if (!isLegacyRegexScript(raw)) return raw;
  const flags = raw.flags && /^[gimsuy]*$/.test(raw.flags) ? raw.flags : "g";
  return {
    id: raw.id,
    cardId: raw.cardId ?? null,
    presetId: null,
    order: raw.order ?? 0,
    extractAsStatePanel: raw.extractAsStatePanel,
    scriptName: raw.name,
    findRegex: `/${raw.pattern}/${flags}`,
    // "$&" was the whole match before, SillyTavern writes {{match}}.
    replaceString: raw.replacement.replaceAll("$&", "{{match}}"),
    trimStrings: [],
    placement:
      raw.scope === "display"
        ? [REGEX_PLACEMENT.AI_OUTPUT]
        : [REGEX_PLACEMENT.USER_INPUT, REGEX_PLACEMENT.AI_OUTPUT],
    disabled: raw.enabled === false,
    markdownOnly: raw.scope !== "prompt",
    promptOnly: raw.scope !== "display",
    runOnEdit: true,
    substituteRegex: SUBSTITUTE_FIND_REGEX.NONE,
    minDepth: null,
    maxDepth: null,
  };
}

export interface RegexTraceStep {
  script: RegexScript;
  before: string;
  after: string;
  /** Why the script did not run. */
  skipped?: "disabled" | "placement" | "guard" | "invalid";
  replaced: RegexReplacement[];
}

/** Runs the scripts one by one and keeps every step, for the debugger. */
export function traceRegexScripts(
  text: string,
  placement: RegexPlacement,
  scripts: readonly RegexScript[],
  substitute: SubstituteParams = (s) => s,
  characterOverride?: string
): RegexTraceStep[] {
  let current = text;
  return scripts.map((script) => {
    const before = current;
    const skipped = script.disabled
      ? ("disabled" as const)
      : !script.placement.includes(placement)
        ? ("placement" as const)
        : isMinorObfuscationRegex(script)
          ? ("guard" as const)
          : !compileRegexScript(script, substitute)
            ? ("invalid" as const)
            : undefined;
    const replaced: RegexReplacement[] = [];
    if (!skipped) {
      current = runRegexScript(script, before, substitute, characterOverride, (r) => replaced.push(r));
    }
    return { script, before, after: current, skipped, replaced };
  });
}

/** Adds the fields version 3 reads, so a protected card made here still works there. */
export function withLegacyFields(script: Omit<RegexScript, "cardId">): Record<string, unknown> {
  const regex = regexFromString(script.findRegex);
  return {
    ...script,
    name: script.scriptName,
    pattern: regex?.source ?? script.findRegex,
    flags: regex?.flags ?? "",
    replacement: script.replaceString.replace(/{{match}}/gi, "$$&"),
    scope: isDisplayOnly(script) ? "display" : script.markdownOnly ? "both" : "prompt",
    enabled: !script.disabled,
  };
}
