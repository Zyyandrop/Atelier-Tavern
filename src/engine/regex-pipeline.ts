import type { RegexScript } from "../types/models";
import {
  getRegexedString,
  REGEX_PLACEMENT,
  runRegexScript,
  type RegexPlacement,
  type SubstituteParams,
} from "./st-regex";

export interface ExtractedStateBlock {
  label: string;
  html: string;
  isPlainText: boolean;
}

export interface ExtractedHiddenNote {
  label: string;
  content: string;
}

export interface DisplayTransformResult {
  cleanNarrative: string;
  hiddenNotes: ExtractedHiddenNote[];
  stateBlocks: ExtractedStateBlock[];
  actionChoices: string[];
}

export interface DisplayRegexOptions {
  placement?: RegexPlacement;
  substitute?: SubstituteParams;
  characterOverride?: string;
  /** 0 = last message. */
  depth?: number;
}

/** Splits text into prose and blocks of HTML, which are shown where they stand. */
export function splitHtmlBlocks(text: string): Array<{ kind: "prose" | "html"; text: string }> {
  const BLOCK =
    /<(div|section|article|details|table|style|center|figure|fieldset|ul|ol|dl|h[1-6]|svg|header|footer|aside|main|nav|form)\b[^>]*>/gi;
  const parts: Array<{ kind: "prose" | "html"; text: string }> = [];
  const push = (kind: "prose" | "html", value: string) => {
    if (!value.trim()) return;
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += "\n" + value;
    else parts.push({ kind, text: value });
  };
  let at = 0;
  for (;;) {
    BLOCK.lastIndex = at;
    const open = BLOCK.exec(text);
    if (!open) break;
    push("prose", text.slice(at, open.index));
    // Walk to the tag that closes this one. Without one, the rest is HTML.
    const sameTag = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "gi");
    sameTag.lastIndex = open.index;
    let depth = 0;
    let end = text.length;
    for (let tag = sameTag.exec(text); tag; tag = sameTag.exec(text)) {
      if (tag[1]) depth -= 1;
      else if (!tag[0].endsWith("/>")) depth += 1;
      if (depth <= 0) {
        end = sameTag.lastIndex;
        break;
      }
    }
    push("html", text.slice(open.index, end));
    at = end;
  }
  push("prose", text.slice(at));
  return parts;
}

const BUILTIN_STATE_TAGS: Array<{ tag: string; label: string }> = [
  { tag: "hidden_state", label: "隐藏状态面板" },
  { tag: "state_data", label: "场景状态数据" },
  { tag: "status_panel", label: "角色状态栏" },
  { tag: "hud", label: "状态面板" },
];

const BUILTIN_HIDDEN_NOTE_TAGS: Array<{ tag: string; label: string }> = [
  { tag: "memory", label: "后台记忆区" },
  { tag: "ooc", label: "OOC / 幕后注释" },
  { tag: "system_note", label: "后台系统注记" },
];

function looksLikeHtml(str: string): boolean {
  return /<(div|span|table|tr|td|p|ul|ol|li|section|header|style|details|summary|dl|dt|dd|b|strong|em|hr|br)\b/i.test(
    str
  );
}

function guessCommentLabel(content: string): string {
  if (/Lorebook Index|Plot Basis|Event_Pool/i.test(content)) return "后台推演（剧情/事件池）";
  if (/记忆区|memory/i.test(content)) return "后台记忆区";
  if (/系统内部信息|状态/i.test(content)) return "系统内部信息";
  return "隐藏推演块（<!-- -->）";
}

/**
 * Converts a FurryBar `<small>...</small>` Markdown status block into sleek HTML
 * for rendering inside our Shadow DOM status panel.
 */
function renderSmallStatusMarkdownToHtml(md: string): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

  const lines = md.split("\n");
  const htmlParts: string[] = [
    `<style>
      .fb-hud { font-size: 12px; line-height: 1.6; }
      .fb-hud hr { border: none; border-top: 1px solid rgba(128,128,128,0.22); margin: 8px 0; }
      .fb-hud .fb-head { font-weight: 700; margin: 4px 0 3px; }
      .fb-hud .fb-row { margin: 2px 0; padding-left: 4px; opacity: 0.92; }
    </style><div class="fb-hud">`,
  ];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^-{3,}$/.test(line)) {
      htmlParts.push("<hr />");
    } else if (/^[-•]\s+/.test(line)) {
      htmlParts.push(`<div class="fb-row">${esc(line.replace(/^[-•]\s+/, ""))}</div>`);
    } else {
      htmlParts.push(`<div class="fb-head">${esc(line)}</div>`);
    }
  }
  htmlParts.push("</div>");
  return htmlParts.join("");
}

function looksLikeStatusSmallBlock(inner: string): boolean {
  return (
    inner.length >= 24 &&
    /(?:基础信息|体力|饱腹|精神|健康|好感|信任|位置|时辰|风险|状态栏|当前互动对象|█{2,}|📅|👤|🎭)/.test(
      inner
    )
  );
}

/**
 * Extracts trailing numbered, lettered, or FurryBar `**选项 1**:` action choices
 * from the very end of the narrative so players can tap them directly as quick replies.
 */
export function extractTrailingActionChoices(narrative: string): {
  body: string;
  choices: string[];
} {
  const lines = narrative.split("\n");
  // Trim trailing blank lines and optional footer hint lines like "（选项只是建议，user可自由输入...）"
  while (lines.length) {
    const tail = lines[lines.length - 1].trim();
    if (!tail) {
      lines.pop();
      continue;
    }
    if (/^[（(].*(?:选项|建议|自由输入|剧情).*[）)]$/.test(tail)) {
      lines.pop();
      continue;
    }
    break;
  }
  if (lines.length < 2) return { body: narrative, choices: [] };

  const choiceRegex =
    /^\s*(?:\*{0,2}选项\s*\d{1,2}\*{0,2}\s*[:：]|【选项\s*\d{1,2}】\s*[:：]?|(?:\d{1,2}|[A-D])[.)、．]|[-•]\s*\[?\d+\]?)\s*(.+)$/;
  const collected: string[] = [];
  let cutIndex = lines.length;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) {
      if (collected.length > 0) {
        // Peek upward past blank lines: keep collecting if the next non-empty line is also a choice or header
        let prevIdx = i - 1;
        while (prevIdx >= 0 && !lines[prevIdx].trim()) prevIdx--;
        const prevLine = prevIdx >= 0 ? lines[prevIdx].trim() : "";
        const isPrevChoice = Boolean(prevLine && choiceRegex.test(prevLine));
        const isPrevHeader =
          collected.length >= 2 &&
          /^(?:\*{0,2}|#{1,3}\s*)(?:\[\s*)?(?:行动选项|可选行动|接下来|你可以选择|Choices?)(?:\s*\])?[：:\s*]*$/i.test(
            prevLine
          );
        if (isPrevChoice || isPrevHeader) {
          continue;
        }
        cutIndex = i;
        break;
      }
      continue;
    }
    const m = line.match(choiceRegex);
    if (m && m[1].trim().length >= 3 && m[1].trim().length <= 180) {
      collected.unshift(m[1].trim());
      cutIndex = i;
    } else {
      // Optional header line right above choices like "### 可选行动" or "行动选项："
      if (
        collected.length >= 2 &&
        /^(?:\*{0,2}|#{1,3}\s*)(?:\[\s*)?(?:行动选项|可选行动|接下来|你可以选择|Choices?)(?:\s*\])?[：:\s*]*$/i.test(
          line
        )
      ) {
        cutIndex = i;
      }
      break;
    }
  }

  if (collected.length < 2 || collected.length > 8) {
    return { body: narrative, choices: [] };
  }

  const body = lines.slice(0, cutIndex).join("\n").trim();
  if (!body) return { body: narrative, choices: [] };
  return { body, choices: collected };
}

/**
 * Strips all hidden reasoning blocks, HTML comments, state blocks, and tags
 * so the Chat List preview always shows clean literary prose (never `<!--`).
 */
export function stripHiddenForPreview(rawText: string): string {
  if (!rawText) return "";
  let s = rawText
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/g, "")
    .replace(
      /<(hidden_state|state_data|status_panel|hud|thinking|memory|ooc|system_note|small)\b[^>]*>[\s\S]*?<\/\1>/gi,
      ""
    )
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/```html[\s\S]*?```/gi, "")
    .replace(/##\s*\[\s*剧情演绎\s*\]/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "[图片]")
    .replace(/[*_`>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length > 80) s = `${s.slice(0, 80)}…`;
  return s;
}

/**
 * Runs display-scoped regex scripts AND natively intercepts:
 * 1) `<!-- ... -->` HTML comment reasoning/index/memory/event-pool blocks -> collapsible `hiddenNotes`
 * 2) `<hidden_state>`, `<state_data>`, `<status_panel>`, `<hud>` & regex HTML/CSS blocks -> Shadow DOM `stateBlocks`
 * 3) Trailing action options (`1. / 2. / 3.`) -> clickable `actionChoices`
 */
export function transformMessageForDisplay(
  rawText: string,
  scripts: RegexScript[],
  options: DisplayRegexOptions = {}
): DisplayTransformResult {
  const hiddenNotes: ExtractedHiddenNote[] = [];
  const stateBlocks: ExtractedStateBlock[] = [];
  const { substitute = (s: string) => s, characterOverride, depth } = options;

  // 0. The player's scripts see the message as it was written, as in SillyTavern.
  let working = getRegexedString(
    rawText || "",
    options.placement ?? REGEX_PLACEMENT.AI_OUTPUT,
    scripts,
    substitute,
    { isMarkdown: true, characterOverride, depth },
    (script, text) => {
      // A comment is hidden notes. Only a script that names "<!" gets to see inside:
      // one that turns "--" into a dash must not break the marks around it.
      const comments: string[] = [];
      const masked = script.findRegex.includes("<!")
        ? text
        : text.replace(/<!--[\s\S]*?(?:-->|$)/g, (all) => `\uE002${comments.push(all) - 1}\uE003`);
      const unmask = (value: string) =>
        value.replace(/\uE002(\d+)\uE003/g, (_all, n: string) => comments[Number(n)]);
      if (!script.extractAsStatePanel) {
        return unmask(runRegexScript(script, masked, substitute, characterOverride));
      }
      // Run on a copy whose matches are fenced off, then lift the fenced parts out.
      const [open, close] = ["\uE000", "\uE001"];
      const fenced = unmask(
        runRegexScript(
          { ...script, replaceString: open + script.replaceString + close },
          masked,
          substitute,
          characterOverride
        )
      );
      return fenced.replace(/\uE000([\s\S]*?)\uE001/g, (_all, block: string) => {
        const rendered = block.trim();
        if (rendered) {
          stateBlocks.push({
            label: script.scriptName || "状态面板",
            html: rendered,
            isPlainText: !looksLikeHtml(rendered),
          });
        }
        return "";
      });
    }
  );

  // 1. Intercept HTML comment hidden blocks <!-- ... --> (native support for FurryBar/hardcore RPG cards!)
  working = working.replace(/<!--([\s\S]*?)-->/g, (_m, inner: string) => {
    const trimmed = (inner || "").trim();
    if (trimmed) {
      hiddenNotes.push({
        label: guessCommentLabel(trimmed),
        content: trimmed,
      });
    }
    return "";
  });

  // Handle streaming unclosed <!-- block gracefully so it never flashes raw comment text while streaming
  const unclosedIdx = working.indexOf("<!--");
  if (unclosedIdx >= 0) {
    const partial = working.slice(unclosedIdx + 4).trim();
    if (partial) {
      hiddenNotes.push({
        label: "后台推演中（<!-- -->）",
        content: partial,
      });
    }
    working = working.slice(0, unclosedIdx);
  }

  // 2. Intercept built-in hidden note tags (<memory>, <ooc>, <system_note>)
  for (const { tag, label } of BUILTIN_HIDDEN_NOTE_TAGS) {
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
    working = working.replace(re, (_m, inner: string) => {
      const trimmed = (inner || "").trim();
      if (trimmed) hiddenNotes.push({ label, content: trimmed });
      return "";
    });
  }

  // 4. Intercept built-in hidden state XML/HTML blocks
  for (const { tag, label } of BUILTIN_STATE_TAGS) {
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
    working = working.replace(re, (_m, inner: string) => {
      const trimmed = (inner || "").trim();
      if (trimmed) {
        stateBlocks.push({
          label,
          html: trimmed,
          isPlainText: !looksLikeHtml(trimmed),
        });
      }
      return "";
    });
  }

  // 4b. Intercept FurryBar `<small>...</small>` Markdown status bar blocks
  working = working.replace(/<small\b[^>]*>([\s\S]*?)<\/small>/gi, (full, inner: string) => {
    const trimmed = (inner || "").trim();
    if (trimmed && looksLikeStatusSmallBlock(trimmed)) {
      stateBlocks.push({
        label: "回合状态栏",
        html: renderSmallStatusMarkdownToHtml(trimmed),
        isPlainText: false,
      });
      return "";
    }
    return full;
  });

  // 5. Intercept standalone HTML+CSS status widget blocks
  working = working.replace(
    /```html\s*([\s\S]*?<style[\s\S]*?<\/style>[\s\S]*?)```/gi,
    (_m, inner: string) => {
      const trimmed = (inner || "").trim();
      if (trimmed) {
        stateBlocks.push({
          label: "卡面状态面板",
          html: trimmed,
          isPlainText: false,
        });
      }
      return "";
    }
  );

  const normalized = working.replace(/\n{3,}/g, "\n\n").trim();
  const { body, choices } = extractTrailingActionChoices(normalized);

  return {
    cleanNarrative: body,
    hiddenNotes,
    stateBlocks,
    actionChoices: choices,
  };
}
