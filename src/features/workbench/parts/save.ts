import {
  patchSession,
  saveCard,
  saveLorebooks,
  savePersona,
  savePromptPreset,
} from "../../../state/data";
import { normalizeSessionMemory } from "../../../engine/memory-engine";
import { selectCardMap, selectSettings } from "../../../state/selectors";
import { errorText, getState, notify } from "../../../state/store";
import type {
  CharacterCard,
  LorebookEntry,
  Persona,
  PromptPreset,
  SessionMemoryState,
} from "../../../types/models";
import { tr } from "../../../ui";

let last: Promise<unknown> = Promise.resolve();

/**
 * One write after the other, each made from what the one before it left. Two
 * fields that are saved at the same moment would undo each other otherwise.
 */
function inOrder(write: () => Promise<unknown> | undefined): Promise<unknown> {
  last = last.then(write).catch((err: unknown) =>
    notify(tr(`没有存上：${errorText(err)}`, `Not saved: ${errorText(err)}`))
  );
  return last;
}

const byId = <T extends { id: string }>(rows: T[], id: string) => rows.find((row) => row.id === id);

export const patchCard = (
  id: string,
  patch: Partial<CharacterCard> | ((card: CharacterCard) => Partial<CharacterCard>)
) =>
  inOrder(() => {
    const card = selectCardMap(getState()).get(id);
    return card && saveCard({ ...card, ...(typeof patch === "function" ? patch(card) : patch), updatedAt: Date.now() });
  });

/** `fresh` is an entry that is not in the database yet: the first change puts it there. */
export const patchEntry = (id: string, patch: Partial<LorebookEntry>, fresh?: LorebookEntry) =>
  inOrder(() => {
    const entry = byId(getState().lorebooks, id) ?? fresh;
    return entry && saveLorebooks([{ ...entry, ...patch, updatedAt: Date.now() }]);
  });

export const patchPersona = (id: string, patch: Partial<Persona>) =>
  inOrder(() => {
    const persona = byId(getState().personas, id);
    return persona && savePersona({ ...persona, ...patch, updatedAt: Date.now() });
  });

export const changePreset = (id: string, change: (preset: PromptPreset) => Partial<PromptPreset>) =>
  inOrder(() => {
    const preset = byId(getState().promptPresets, id);
    return preset && savePromptPreset({ ...preset, ...change(preset), updatedAt: Date.now() });
  });

export const changeMemory = (
  sessionId: string,
  change: (memory: SessionMemoryState) => Partial<SessionMemoryState>
) =>
  inOrder(() => {
    const now = getState();
    const session = byId(now.sessions, sessionId);
    if (!session) return undefined;
    const memory = normalizeSessionMemory(session.memory, selectSettings(now).memoryAutoArchiveSteps);
    return patchSession(sessionId, { memory: { ...memory, ...change(memory), updatedAt: Date.now() } });
  });
