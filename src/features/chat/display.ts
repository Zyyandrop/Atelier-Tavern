import { createContext, useMemo } from "react";
import { transformMessageForDisplay, type DisplayTransformResult } from "../../engine/regex-pipeline";
import { getRegexedString, REGEX_PLACEMENT, type SubstituteParams } from "../../engine/st-regex";
import { substituteFor, useDisplayRegex } from "../../state/runtime";
import { selectSession } from "../../state/selectors";
import { getState } from "../../state/store";
import type { ChatMessage, RegexScript } from "../../types/models";

export interface DisplayRules {
  scripts: RegexScript[];
  /** Whether a script asks how far from the end a message stands. If none does, a new message changes no other. */
  usesDepth: boolean;
}

export const NO_RULES: DisplayRules = { scripts: [], usesDepth: false };
export const DisplayContext = createContext<DisplayRules>(NO_RULES);

/** The scripts that change how the open chat is shown. */
export function useDisplayRules(): DisplayRules {
  const scripts = useDisplayRegex();
  return useMemo(
    () => ({ scripts, usesDepth: scripts.some((s) => !s.disabled && (s.minDepth !== null || s.maxDepth !== null)) }),
    [scripts]
  );
}

let filled: { messages: ChatMessage[]; charName: string; substitute: SubstituteParams } | undefined;

/** Fills in macros as the chat stands now. */
const macrosFor = (charName: string): SubstituteParams => (text, override) => {
  if (!text.includes("{{")) return text;
  const now = getState();
  if (filled?.messages !== now.messages || filled.charName !== charName) {
    filled = { messages: now.messages, charName, substitute: substituteFor(now, selectSession(now), charName) };
  }
  return filled.substitute(text, override);
};

export const showReply = (text: string, { scripts }: DisplayRules, name: string, depth?: number): DisplayTransformResult =>
  transformMessageForDisplay(text, scripts, { substitute: macrosFor(name), characterOverride: name, depth });

const showAs = (placement: 1 | 6) => (text: string, { scripts }: DisplayRules, name: string, depth?: number): string =>
  getRegexedString(text, placement, scripts, macrosFor(name), { isMarkdown: true, characterOverride: name, depth });

export const showPlayerLine = showAs(REGEX_PLACEMENT.USER_INPUT);
export const showThinking = showAs(REGEX_PLACEMENT.REASONING);

const OFFER_START = /^\s*(?:\*{0,2}\s*选(?:项|$)|【(?:选项|选?$)|(?:\*{0,2}|#{1,3}\s*)(?:行动选项|可选行动)|\*{1,2}\s*$|(?:\d{1,2}|[A-D])(?:$|[.)、．](?:\s|$)))/;
/** What may still become an offer, or the note below the offers. */
const UNFINISHED_LINE = 48;

/**
 * A reply while it is being written. Its last line may be half a tag, an open
 * mark or the first of the offers: that must not flash as text.
 */
export function showUnfinished(text: string, rules: DisplayRules, name: string): DisplayTransformResult {
  const written = text.replace(/<[a-z/!][^<>]{0,200}$/i, "");
  const shown = showReply(written, rules, name, 0);
  if (shown.actionChoices.length) return shown;
  // The next offer has only begun and is none yet: those above it stay where they are instead of leaving and coming back
  const lineStart = written.lastIndexOf("\n");
  if (lineStart > 0 && written.length - lineStart <= UNFINISHED_LINE) {
    const before = showReply(written.slice(0, lineStart), rules, name, 0);
    if (before.actionChoices.length) return before;
  }
  const lines = shown.cleanNarrative.split("\n");
  while (lines.length > 1 && (OFFER_START.test(lines[lines.length - 1]) || !lines[lines.length - 1].trim())) lines.pop();
  return { ...shown, cleanNarrative: closeMarks(lines.join("\n")) };
}

/** Closes ** and * that are still open in the last paragraph. */
function closeMarks(text: string): string {
  const start = text.lastIndexOf("\n\n") + 1;
  const last = text.slice(start);
  const bold = last.match(/\*\*/g)?.length ?? 0;
  const single = last.replace(/\*\*/g, "").match(/\*/g)?.length ?? 0;
  const open = /^\s*\*[ \t]+/.test(last) ? 0 : single % 2;
  const closed = last + (open ? "*" : "") + (bold % 2 ? "**" : "");
  return text.slice(0, start) + closed.replace(/\*\*\s*\*\*$/, "").replace(/(^|[^*])\*\s*\*$/, "$1");
}
