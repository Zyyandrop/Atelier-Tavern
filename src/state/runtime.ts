import { useEffect, useMemo, useState } from "react";
import { resolveRuntimeCardsPool } from "../engine/card-crypto";
import { evaluateMacros } from "../engine/macros";
import {
  assemblePrompt,
  type AssembleInput,
  type GroupAssembleContext,
} from "../engine/prompt-assembler";
import {
  getRegexedString,
  selectActiveScripts,
  type RegexPlacement,
  type SubstituteParams,
} from "../engine/st-regex";
import type {
  ApiPreset,
  AssembledPromptPreview,
  CharacterCard,
  ChatMessage,
  ChatSession,
  LorebookEntry,
  RegexScript,
  StorylineItem,
} from "../types/models";
import {
  activeText,
  findLast,
  groupContext,
  selectActiveRegex,
  selectAllowedRegexOwners,
  selectApiPreset,
  selectCardMap,
  selectPersona,
  selectPromptPreset,
  selectSession,
  selectSessionHasSealed,
  selectSettings,
  sessionCardIds,
} from "./selectors";
import { getState, useStore, type State } from "./store";

/** The cards, entries and scripts of a session as the model gets them: protected cards opened. */
export interface SessionRuntime {
  card: CharacterCard;
  storyline: StorylineItem | null;
  group: GroupAssembleContext | null;
  /** Who writes the next reply */
  speaker: CharacterCard;
  lorebooks: LorebookEntry[];
  regexScripts: RegexScript[];
  antiLeakGuard: boolean;
  sealedCardIds: Set<string>;
}

export async function resolveRuntime(
  now: State,
  session: ChatSession,
  history: readonly ChatMessage[],
  speakerId?: string
): Promise<SessionRuntime> {
  const cards = selectCardMap(now);
  const card = cards.get(session.cardId);
  if (!card) throw new Error("这段对话的角色卡已被删除。");
  const ids = sessionCardIds(session);
  const involved = [...ids].flatMap((id) => cards.get(id) ?? []);
  const pool = await resolveRuntimeCardsPool(
    involved,
    now.lorebooks.filter((e) => e.cardId === null || ids.has(e.cardId)),
    now.regexScripts
  );
  const open = (c: CharacterCard) => pool.resolvedCards.get(c.id) ?? c;
  const group = groupContext(session, cards, history, speakerId);
  const opened = open(card);
  return {
    card: opened,
    storyline: opened.storylines?.find((sl) => sl.id === session.activeStorylineId) ?? null,
    group: group && {
      speakerCard: open(group.speakerCard),
      memberCards: group.memberCards.map(open),
      worldCards: group.worldCards.map(open),
    },
    speaker: group?.speakerCard ?? card,
    lorebooks: pool.lorebooks,
    regexScripts: selectActiveScripts(pool.regexScripts, {
      cardIds: ids,
      presetId: selectPromptPreset(now)?.id,
      allowed: selectAllowedRegexOwners(now),
    }),
    antiLeakGuard: pool.antiLeakGuard,
    sealedCardIds: pool.sealedCardIds,
  };
}

export function assembleFor(
  now: State,
  session: ChatSession,
  runtime: SessionRuntime,
  messages: ChatMessage[],
  apiPreset: ApiPreset,
  extra: Partial<AssembleInput> = {}
): AssembledPromptPreview {
  const persona = selectPersona(now);
  const promptPreset = selectPromptPreset(now);
  if (!persona || !promptPreset) throw new Error("缺少有效的身份或提示词预设，请先在工作台里检查。");
  const set = selectSettings(now);
  return assemblePrompt({
    sessionId: session.id,
    card: runtime.card,
    activeStoryline: runtime.storyline,
    groupContext: runtime.group,
    persona,
    promptPreset,
    apiPreset,
    messages,
    lorebooks: runtime.lorebooks,
    regexScripts: runtime.regexScripts,
    variables: session.variables ?? {},
    lorebookState: session.lorebookState ?? { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: set.allowEnglishThinkingGlobal,
    contentRating: set.contentRating,
    useCustomRatingDirective: set.useCustomRatingDirective,
    customRatingDirective: set.customRatingDirective,
    antiLeakGuard: runtime.antiLeakGuard,
    sessionMemory: session.memory,
    storyDirection: session.storyDirection,
    hiddenBlockMode: set.hiddenBlockMode,
    enableTrailingActionChoices: set.enableTrailingActionChoices,
    trailingActionChoicesCount: set.trailingActionChoicesCount,
    intimacyPacing: set.intimacyPacing,
    ...extra,
  });
}

/** Fills in macros for a script, without letting it change the session's variables. */
export function substituteFor(now: State, session: ChatSession | null, charName: string): SubstituteParams {
  const said = now.messages.filter((m) => !m.excludedFromContext);
  const context = {
    userName: selectPersona(now)?.name || "旅人",
    variables: session?.variables ?? {},
    lastMessage: activeText(said.at(-1)),
    lastUserMessage: activeText(findLast(said, (m) => m.role === "user")),
    lastCharMessage: activeText(findLast(said, (m) => m.role === "assistant")),
  };
  return (text, characterOverride) =>
    evaluateMacros(text, { ...context, charName: characterOverride ?? charName }).text;
}

/** Runs the scripts that change the stored text itself: on sending, on replies, on editing. */
export async function applyStoredRegex(
  text: string,
  placement: RegexPlacement,
  session: ChatSession,
  charName: string,
  options: { isEdit?: boolean; scripts?: RegexScript[]; depth?: number } = {}
): Promise<string> {
  const now = getState();
  const scripts = options.scripts ?? (await resolveRuntime(now, session, now.messages)).regexScripts;
  return getRegexedString(text, placement, scripts, substituteFor(now, session, charName), {
    isEdit: options.isEdit,
    depth: options.depth,
    characterOverride: charName,
  });
}

/** The scripts that change what is shown in the open session, those of protected cards included. */
export function useDisplayRegex(): RegexScript[] {
  const open = useStore(selectActiveRegex);
  const sealed = useStore(selectSessionHasSealed);
  const session = useStore(selectSession);
  const allowed = useStore(selectAllowedRegexOwners);
  const [opened, setOpened] = useState<{ sessionId: string; scripts: RegexScript[] } | null>(null);
  const sessionId = session?.id;

  useEffect(() => {
    if (!sealed || !session) return;
    let current = true;
    resolveRuntime(getState(), session, [])
      .then(({ regexScripts }) => {
        if (current) setOpened({ sessionId: session.id, scripts: regexScripts });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
    // The session object changes with every reply; its scripts do not.
  }, [sealed, sessionId, allowed, open]);

  return sealed && opened?.sessionId === sessionId ? opened!.scripts : open;
}

/** What would be sent now. The texts of protected cards are blacked out. */
export function useContextPreview(): AssembledPromptPreview | null {
  const now = useStore((s) => s.messages);
  const session = useStore(selectSession);
  const apiPreset = useStore(selectApiPreset);
  const inputs = [
    now, session, apiPreset,
    useStore(selectPersona), useStore(selectPromptPreset), useStore(selectSettings),
    useStore(selectActiveRegex), useStore((s) => s.lorebooks), useStore((s) => s.cards),
  ];
  const [preview, setPreview] = useState<AssembledPromptPreview | null>(null);

  useEffect(() => {
    if (!session || !apiPreset) return setPreview(null);
    let current = true;
    const state = getState();
    resolveRuntime(state, session, state.messages)
      .then((runtime) => {
        const next = assembleFor(state, session, runtime, state.messages, apiPreset, {
          redactSealedCardIds: runtime.sealedCardIds,
        });
        if (current) setPreview(next);
      })
      .catch(() => current && setPreview(null));
    return () => {
      current = false;
    };
  }, inputs);

  return preview;
}

/** Macros for showing messages of the open session. */
export function useSubstitute(charName: string): SubstituteParams {
  const session = useStore(selectSession);
  const persona = useStore(selectPersona);
  const messages = useStore((s) => s.messages);
  return useMemo(
    () => substituteFor(getState(), session, charName),
    [session?.variables, persona?.name, messages, charName]
  );
}
