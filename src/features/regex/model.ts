/**
 * What the regex pages work with, without interface and without the database.
 * The rules follow SillyTavern `public/scripts/extensions/regex/index.js`
 * (release 591f1ebe), AGPL-3.0, © SillyTavern contributors.
 */
import { makeId } from "../../db/database";
import { isSealedCard } from "../../engine/card-crypto";
import {
  isMinorObfuscationRegex,
  REGEX_PLACEMENT,
  regexFromString,
  regexScriptType,
  type RegexScriptType,
} from "../../engine/st-regex";
import {
  selectAllowedRegexOwners,
  selectCardMap,
  selectPromptPreset,
  selectSessionCardIds,
} from "../../state/selectors";
import { derive } from "../../state/store";
import type { RegexPreset, RegexScript } from "../../types/models";

/** Scripts that belong together: the global ones, those of the prompt preset, those of one card. */
export interface ScriptGroup {
  /** "global", or the id of the preset or the card */
  id: string;
  type: RegexScriptType;
  /** The name of the preset or the card */
  owner: string;
  scripts: RegexScript[];
  allowed: boolean;
  /** Of a protected card nobody sees the scripts, only their number */
  sealed: boolean;
  count: number;
}

/** The groups in force for the open chat, in the order they run. */
export const selectGroups = derive(
  [(s) => s.regexScripts, selectSessionCardIds, selectCardMap, selectPromptPreset, selectAllowedRegexOwners],
  (all, cardIds, cards, preset, allowed): ScriptGroup[] => {
    const sorted = [...all].sort((a, b) => a.order - b.order);
    const group = (type: RegexScriptType, id: string, owner: string): ScriptGroup => {
      const scripts = sorted.filter(
        (s) => regexScriptType(s) === type && (type === "global" || (s.cardId ?? s.presetId) === id)
      );
      return { id, type, owner, scripts, allowed: type === "global" || allowed.has(id), sealed: false, count: scripts.length };
    };
    return [
      group("global", "global", ""),
      ...(preset ? [group("preset", preset.id, preset.name)] : []),
      ...[...cardIds].flatMap((id) => {
        const card = cards.get(id);
        if (!card) return [];
        const scoped = group("scoped", id, card.name);
        return isSealedCard(card)
          ? { ...scoped, scripts: [], sealed: true, count: card.protection?.sealedRegexCount ?? 0 }
          : scoped;
      }),
    ];
  }
);

export const ownerOf = (group: Pick<ScriptGroup, "id" | "type">): Pick<RegexScript, "cardId" | "presetId"> => ({
  cardId: group.type === "scoped" ? group.id : null,
  presetId: group.type === "preset" ? group.id : null,
});

export const groupOf = (groups: readonly ScriptGroup[], script: Pick<RegexScript, "id">): ScriptGroup | undefined =>
  groups.find((g) => g.scripts.some((s) => s.id === script.id));

const STEP = 10;
export const nextOrder = (group: ScriptGroup): number =>
  group.scripts.reduce((last, s) => Math.max(last, s.order), -STEP) + STEP;

/** A new script starts as in SillyTavern: player input, shown only, runs on edit. */
export const blankScript = (group: ScriptGroup): RegexScript => ({
  id: makeId("rx"),
  ...ownerOf(group),
  order: nextOrder(group),
  scriptName: "",
  findRegex: "",
  replaceString: "",
  trimStrings: [],
  placement: [REGEX_PLACEMENT.USER_INPUT],
  disabled: false,
  markdownOnly: true,
  promptOnly: false,
  runOnEdit: true,
  substituteRegex: 0,
  minDepth: null,
  maxDepth: null,
});

/** Why a script never does anything, whatever the text. */
export type ScriptProblem = "guard" | "empty" | "invalid" | "nowhere" | "depth";

export function problemOf(script: RegexScript): ScriptProblem | null {
  if (!script.findRegex) return "empty";
  // With macros the pattern is only known when it runs.
  if (!script.substituteRegex && !regexFromString(script.findRegex)) return "invalid";
  if (isMinorObfuscationRegex(script)) return "guard";
  if (!script.placement.length) return "nowhere";
  const { minDepth, maxDepth } = script;
  if (minDepth !== null && maxDepth !== null && maxDepth >= 0 && maxDepth < minDepth) return "depth";
  return null;
}

/** Numbers the scripts in the order given. Returns those whose number changed. */
export function renumber(scripts: readonly RegexScript[], before: readonly RegexScript[] = scripts): RegexScript[] {
  const old = new Map(before.map((s) => [s.id, s]));
  return scripts
    .map((s, i) => ({ ...s, order: i * STEP }))
    .filter((s) => {
      const was = old.get(s.id);
      return !was || was.order !== s.order || was.disabled !== s.disabled;
    });
}

export const inOrder = (scripts: readonly RegexScript[], ids: readonly string[]): RegexScript[] =>
  ids.flatMap((id) => scripts.find((s) => s.id === id) ?? []);

/* Regex presets: which scripts are on, and their order */

const knows = (preset: RegexPreset, group: ScriptGroup): boolean =>
  group.type === "global" || !preset.ownerIds || preset.ownerIds.includes(group.id);

/** The scripts that are on now. What a preset holds about cards that are not open is kept. */
export function capture(groups: readonly ScriptGroup[], preset?: RegexPreset): Pick<RegexPreset, "enabledIds" | "ownerIds"> {
  const here = new Set(groups.flatMap((g) => g.scripts.map((s) => s.id)));
  const owners = groups.filter((g) => g.type !== "global").map((g) => g.id);
  return {
    enabledIds: [
      ...groups.flatMap((g) => g.scripts.filter((s) => !s.disabled).map((s) => s.id)),
      ...(preset?.enabledIds ?? []).filter((id) => !here.has(id)),
    ],
    ownerIds: [...new Set([...owners, ...(preset?.ownerIds ?? [])])],
  };
}

export function differs(preset: RegexPreset, groups: readonly ScriptGroup[]): boolean {
  const on = new Set(preset.enabledIds);
  return groups.some((g) => knows(preset, g) && g.scripts.some((s) => s.disabled === on.has(s.id)));
}

/**
 * The scripts a preset changes. Those that are off keep their place in the list
 * (SillyTavern moves them to the top); the others take the preset's order.
 */
export function applied(preset: RegexPreset, groups: readonly ScriptGroup[]): RegexScript[] {
  const place = new Map(preset.enabledIds.map((id, i) => [id, i]));
  return groups.filter((g) => knows(preset, g)).flatMap(({ scripts }) => {
    const on = scripts
      .filter((s) => place.has(s.id))
      .sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
    let taken = 0;
    const next = scripts.map((s) =>
      place.has(s.id) ? { ...on[taken++], disabled: false } : { ...s, disabled: true }
    );
    return renumber(next, scripts);
  });
}
