import type { RegexScript } from "../types/models";
import { isMinorObfuscationRegex } from "./st-preset-import";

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

function compileRegex(script: RegexScript): RegExp | null {
  try {
    const flags = script.flags && /^[gimsuy]*$/.test(script.flags) ? script.flags : "g";
    return new RegExp(script.pattern, flags);
  } catch {
    return null;
  }
}

export function applyPromptRegexScripts(
  text: string,
  scripts: RegexScript[],
  options?: { blockMinorObfuscation?: boolean }
): string {
  let out = text;
  const blockMinor = options?.blockMinorObfuscation ?? true;
  const active = scripts
    .filter((s) => s.enabled && (s.scope === "prompt" || s.scope === "both"))
    .sort((a, b) => a.order - b.order);

  for (const script of active) {
    if (blockMinor && isMinorObfuscationRegex(script)) continue;
    const re = compileRegex(script);
    if (!re) continue;
    out = out.replace(re, script.replacement);
  }
  return out;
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

export function sanitizeStatusHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "");
}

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
function extractTrailingActionChoices(narrative: string): {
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
  scripts: RegexScript[]
): DisplayTransformResult {
  let working = rawText || "";
  const hiddenNotes: ExtractedHiddenNote[] = [];
  const stateBlocks: ExtractedStateBlock[] = [];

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

  // 3. Apply display-scoped regex scripts
  const active = scripts
    .filter((s) => s.enabled && (s.scope === "display" || s.scope === "both"))
    .sort((a, b) => a.order - b.order);

  for (const script of active) {
    const re = compileRegex(script);
    if (!re) continue;
    if (script.extractAsStatePanel) {
      working = working.replace(re, (...args) => {
        const matchStr = String(args[0] ?? "");
        const rendered = matchStr.replace(re, script.replacement).trim();
        if (rendered) {
          stateBlocks.push({
            label: script.name || "状态面板",
            html: sanitizeStatusHtml(rendered),
            isPlainText: !looksLikeHtml(rendered),
          });
        }
        return "";
      });
    } else {
      working = working.replace(re, script.replacement);
    }
  }

  // 4. Intercept built-in hidden state XML/HTML blocks
  for (const { tag, label } of BUILTIN_STATE_TAGS) {
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
    working = working.replace(re, (_m, inner: string) => {
      const trimmed = (inner || "").trim();
      if (trimmed) {
        stateBlocks.push({
          label,
          html: sanitizeStatusHtml(trimmed),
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
        html: sanitizeStatusHtml(renderSmallStatusMarkdownToHtml(trimmed)),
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
          html: sanitizeStatusHtml(trimmed),
          isPlainText: false,
        });
      }
      return "";
    }
  );

  working = working.replace(
    /(<(?:div|section|details)\b[^>]*>[\s\S]*?<\/(?:div|section|details)>\s*<style\b[^>]*>[\s\S]*?<\/style>|<style\b[^>]*>[\s\S]*?<\/style>\s*<(?:div|section|details)\b[^>]*>[\s\S]*?<\/(?:div|section|details)>)/gi,
    (_m, block: string) => {
      const trimmed = (block || "").trim();
      if (trimmed) {
        stateBlocks.push({
          label: "状态栏",
          html: sanitizeStatusHtml(trimmed),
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
