import { readAutopilot } from "../engine/autopilot";
import { DEFAULT_CURRENCY_RATES, DEFAULT_MODEL_PRICE_TABLE } from "../engine/billing";
import { isSealedCard } from "../engine/card-crypto";
import type { GroupAssembleContext } from "../engine/prompt-assembler";
import { selectActiveScripts } from "../engine/st-regex";
import { DEFAULT_SMALL_MODEL_CONFIG } from "../engine/small-model-helper";
import type {
  Realism,
  ApiPreset,
  AppSettings,
  CharacterCard,
  ChatMessage,
  ChatSession,
  Persona,
  PromptPreset,
  ReadingPreferences,
} from "../types/models";
import { lookInUse, offersExperiments } from "../modes/looks";
import { derive, type State } from "./store";

const settings = (s: State) => s.settings;
const sessions = (s: State) => s.sessions;
const messages = (s: State) => s.messages;

export const selectCardMap = derive([(s) => s.cards], (cards) => new Map(cards.map((c) => [c.id, c])));

export const selectSession = derive(
  [sessions, (s) => s.activeSessionId],
  (all, id) => all.find((s) => s.id === id) ?? null
);

export const selectCard = derive([selectCardMap, selectSession], (cards, session) =>
  session ? (cards.get(session.cardId) ?? null) : null
);

export const selectStoryline = derive([selectCard, selectSession], (card, session) =>
  session?.activeStorylineId
    ? (card?.storylines?.find((sl) => sl.id === session.activeStorylineId) ?? null)
    : null
);

export const selectPersona = derive([(s) => s.personas, selectSession, settings], (personas, session, set): Persona | null => {
  const id = session?.personaId || set?.activePersonaId;
  return personas.find((p) => p.id === id) ?? personas[0] ?? null;
});

export const selectPromptPreset = derive(
  [(s) => s.promptPresets, settings],
  (presets, set): PromptPreset | null => presets.find((p) => p.id === set?.activePromptPresetId) ?? presets[0] ?? null
);

export const selectApiPreset = derive(
  [(s) => s.apiPresets, settings],
  (presets, set): ApiPreset | null => presets.find((p) => p.id === set?.activePresetId) ?? presets[0] ?? null
);

/** Every card that takes part in a session: its own, or all of a group. */
export function sessionCardIds(session: ChatSession | null): Set<string> {
  if (!session) return new Set();
  return new Set([
    session.cardId,
    ...(session.isGroup ? [...(session.memberCardIds ?? []), ...(session.worldCardIds ?? [])] : []),
  ]);
}

export const selectSessionCardIds = derive([selectSession], sessionCardIds);

export const selectSessionHasSealed = derive([selectSessionCardIds, selectCardMap], (ids, cards) =>
  [...ids].some((id) => isSealedCard(cards.get(id)))
);

export const selectScopedLorebooks = derive([(s) => s.lorebooks, selectSessionCardIds], (all, ids) =>
  all.filter((entry) => entry.cardId === null || ids.has(entry.cardId))
);

const NO_OWNERS: string[] = [];
export const selectAllowedRegexOwners = derive(
  [settings],
  (set) => new Set(set?.allowedRegexOwners ?? NO_OWNERS)
);

/** The scripts in force for the open session, in the order they run. */
export const selectActiveRegex = derive(
  [(s) => s.regexScripts, selectSessionCardIds, selectPromptPreset, selectAllowedRegexOwners],
  (all, cardIds, preset, allowed) =>
    selectActiveScripts(all, { cardIds, presetId: preset?.id, allowed })
);

/** Entries per card. A protected card tells its own number. */
export const selectLorebookCounts = derive([(s) => s.lorebooks, (s) => s.cards], (entries, cards) => {
  const counts: Record<string, number> = {};
  for (const { cardId } of entries) if (cardId) counts[cardId] = (counts[cardId] ?? 0) + 1;
  for (const card of cards) {
    if (isSealedCard(card) && card.protection) counts[card.id] = card.protection.sealedLorebookCount;
  }
  return counts;
});

export const selectReading = derive([settings], (set): ReadingPreferences => ({
  readingFont: set?.readingFont === "wenkai" || set?.readingFont === "sans" ? set.readingFont : "serif",
  readingSize:
    set?.readingSize === 16 || set?.readingSize === 18.5 || set?.readingSize === 20 ? set.readingSize : 17,
  readingWidth: set?.readingWidth === 34 || set?.readingWidth === 46 ? set.readingWidth : 38,
}));

/** What the two sliders say when they are seen for the first time */
const NO_REALISM: Realism = { on: false, light: 0.7, wear: 0.4 };

/** The settings with every default filled in. */
export const readSettings = (set: AppSettings | null) => ({
  theme: set?.theme ?? ("light" as const),
  uiMode: set?.uiMode ?? ("full" as const),
  uiStyle: lookInUse(set),
  experimentalLooks: offersExperiments(set),
  lastExperimentalLook: set?.lastExperimentalLook,
  energySaving: set?.energySaving ?? false,
  realism: set?.realism ?? NO_REALISM,
  supportNoteOff: set?.supportNoteOff ?? false,
  contentRating: set?.contentRating ?? ("12+" as const),
  useCustomRatingDirective: set?.useCustomRatingDirective ?? false,
  customRatingDirective: set?.customRatingDirective ?? "",
  displayCurrency: set?.displayCurrency ?? ("EUR" as const),
  currencyRates: set?.currencyRates ?? DEFAULT_CURRENCY_RATES,
  modelPriceTable: set?.modelPriceTable ?? DEFAULT_MODEL_PRICE_TABLE,
  showMessageCostBar: set?.showMessageCostBar ?? true,
  smallModelConfig: set?.smallModelConfig ?? DEFAULT_SMALL_MODEL_CONFIG,
  allowEnglishThinkingGlobal: set?.allowEnglishThinkingGlobal ?? true,
  hiddenBlockMode: set?.hiddenBlockMode ?? ("smart" as const),
  memoryAutoArchiveSteps: set?.memoryAutoArchiveSteps ?? 10,
  enableTrailingActionChoices: set?.enableTrailingActionChoices ?? true,
  trailingActionChoicesCount: set?.trailingActionChoicesCount ?? 5,
  intimacyPacing: set?.intimacyPacing ?? ("direct" as const),
  smartRoutingEnabled: set?.smartRoutingEnabled ?? false,
  smartRoutingBudget: set?.smartRoutingBudget ?? ("mid" as const),
  smartRoutingJudge: set?.smartRoutingJudge ?? ("small_model" as const),
  toolCallingEnabled: set?.toolCallingEnabled ?? false,
  discoverBlurCovers: set?.discoverBlurCovers ?? false,
  blockedAuthors: set?.blockedAuthors ?? NO_OWNERS,
  workshopTag: set?.workshopTag || "atelier-furry",
  autopilot: readAutopilot(set?.autopilot),
});
export type FullSettings = ReturnType<typeof readSettings>;
export const selectSettings = derive([settings], readSettings);

export const isWebSearchOn = (session: ChatSession | null, preset: ApiPreset | null): boolean =>
  session?.webSearchEnabled ?? preset?.enableWebSearch ?? false;

/** Tools need a protocol that can call them. The session decides before the defaults. */
export function isToolCallingOn(
  session: ChatSession | null,
  preset: ApiPreset | null,
  set: Pick<FullSettings, "toolCallingEnabled">
): boolean {
  if (preset?.protocol !== "openrouter" && preset?.protocol !== "openai") return false;
  return session?.toolCallingEnabled ?? (set.toolCallingEnabled || Boolean(preset.enableToolCalling));
}

// Array.findLast is missing in the web views of older phones.
export function findLast<T>(rows: readonly T[], test: (row: T) => boolean): T | undefined {
  for (let i = rows.length - 1; i >= 0; i--) if (test(rows[i])) return rows[i];
  return undefined;
}

export const activeText = (message?: ChatMessage): string =>
  (message?.swipes[message.activeSwipeIndex] ?? message?.swipes[0])?.content ?? "";

/** Who is in a group and who speaks next: the one asked for, or whoever comes after the last. */
export function groupContext(
  session: ChatSession,
  cards: ReadonlyMap<string, CharacterCard>,
  history: readonly ChatMessage[],
  speakerId?: string
): GroupAssembleContext | null {
  if (!session.isGroup) return null;
  const pick = (ids?: string[]) =>
    (ids ?? []).flatMap((id) => {
      const card = cards.get(id);
      return card ? [card] : [];
    });
  const memberCards = pick(session.memberCardIds);
  const worldCards = pick(session.worldCardIds);
  const all = [...memberCards, ...worldCards];
  if (!all.length) return null;

  const asked = speakerId ? all.find((c) => c.id === speakerId) : undefined;
  if (asked) return { speakerCard: asked, memberCards, worldCards };
  const last = findLast(history, (m) => m.role === "assistant" && Boolean(m.speakerCardId));
  const candidates = memberCards.length ? memberCards : all;
  const at = last ? candidates.findIndex((c) => c.id === last.speakerCardId) : -1;
  return { speakerCard: candidates[(at + 1) % candidates.length], memberCards, worldCards };
}

export const selectLastMessage = (s: State): ChatMessage | undefined => messages(s).at(-1);

export interface RegexPermissionRequest {
  ownerId: string;
  kind: "card" | "preset";
  name: string;
  count: number;
}

/** A card or preset in use that brought scripts along, and that the player was not asked about yet. */
export const selectRegexPermissionRequest = derive(
  [selectSessionCardIds, selectCardMap, selectPromptPreset, (s) => s.regexScripts, settings],
  (cardIds, cards, preset, scripts, set): RegexPermissionRequest | null => {
    const asked = new Set(set?.askedRegexOwners);
    for (const id of cardIds) {
      const card = cards.get(id);
      const count =
        card?.protection?.sealedRegexCount || scripts.filter((s) => s.cardId === id).length;
      if (card && count && !asked.has(id)) return { ownerId: id, kind: "card", name: card.name, count };
    }
    const count = preset ? scripts.filter((s) => s.presetId === preset.id).length : 0;
    return preset && count && !asked.has(preset.id)
      ? { ownerId: preset.id, kind: "preset", name: preset.name, count }
      : null;
  }
);
