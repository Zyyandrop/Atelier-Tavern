import { estimateTokensRough } from "../../engine/prompt-assembler";
import type { CharacterCard, LorebookEntry } from "../../types/models";
import { getLanguage, tr } from "../../ui";

export const number = (n: number): string => n.toLocaleString(getLanguage());

/** Letters without the blanks between them, as a writer counts. */
export const lengthOf = (text: string): number => {
  let n = 0;
  for (const letter of text) if (letter.trim()) n++;
  return n;
};
export const sizeOf = (text: string): string => {
  const n = lengthOf(text);
  return n ? tr(`${number(n)} 字`, n === 1 ? "1 character" : `${number(n)} characters`) : "";
};

export const kindName = (card: Pick<CharacterCard, "cardKind">): string =>
  card.cardKind === "world" ? tr("世界", "World") : tr("角色", "Character");

/** What still has to be written before one can play. */
export const isUnfinished = (card: CharacterCard): boolean => !card.description.trim() || !card.firstMes.trim();

/** All that is sent to the model because of this card. Of the entries, those that are switched on. */
export function weightOf(card: CharacterCard, entries: readonly LorebookEntry[]): { letters: number; tokens: number } {
  const text = [
    card.description, card.personality, card.scenario, card.mesExample, card.systemPrompt,
    card.postHistoryInstructions, card.freeModeRules, card.responseFormat, card.firstMes,
    ...card.alternateGreetings,
    ...card.storylines.flatMap((s) => [s.summary, s.firstMes, s.freeModeRules, s.responseFormat]),
    ...entries.filter((e) => e.enabled).map((e) => e.content),
  ].join("\n");
  return { letters: lengthOf(text), tokens: estimateTokensRough(text) };
}

/** The first line that says something, for lists. */
export const firstLine = (text: string): string =>
  text.replace(/<!--[\s\S]*?-->|<hidden_state>[\s\S]*?<\/hidden_state>|<[^>]+>/g, " ").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
