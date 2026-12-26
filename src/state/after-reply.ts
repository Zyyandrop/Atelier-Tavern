import { db, makeId } from "../db/database";
import { isOpenRouterPreset } from "../engine/billing";
import { reconcileOpenRouterGeneration } from "../engine/llm-client";
import {
  buildOfflineMemoryArchive,
  extractMemoryDeltasFromReply,
  getArchiveCandidateMessages,
  mergeReplyMemoryDeltas,
  normalizeSessionMemory,
  resolveArchiveApiPreset,
  runIncrementalMemoryArchive,
  type IncrementalArchiveResult,
} from "../engine/memory-engine";
import type { ApiPreset, ChatSession, SessionMemoryState, TokenUsage } from "../types/models";
import { tr } from "../ui/language";
import { loadMessages, patchSession, refreshCredits } from "./data";
import { selectCardMap, selectPersona, selectSettings } from "./selectors";
import { getState, notify, setState } from "./store";

/** Takes the short note and the anchors out of a reply. Costs no tokens. */
export function captureMemory(session: ChatSession, reply: string, seq: number): SessionMemoryState {
  const steps = selectSettings(getState()).memoryAutoArchiveSteps;
  const memory = normalizeSessionMemory(session.memory, steps);
  const merged = mergeReplyMemoryDeltas(memory, extractMemoryDeltasFromReply(reply, seq), seq, () => makeId("anc"));
  if (merged.addedAnchorCount > 0) {
    notify(tr(`已记下 ${merged.addedAnchorCount} 条细节。`, `Noted ${merged.addedAnchorCount} details.`));
  }
  const changed = merged.addedStepBeat || merged.addedAnchorCount > 0 || merged.resolvedCount > 0;
  return changed ? merged.next : memory;
}

const archiving = new Set<string>();

/** Writes a chapter into what the memory is now: the story may have gone on meanwhile. */
async function addChapter(
  sessionId: string,
  { chapter, newAnchors, resolvedAnchorIds }: IncrementalArchiveResult
): Promise<boolean> {
  const fresh = await db.sessions.get(sessionId);
  if (!fresh) return false;
  const current = normalizeSessionMemory(fresh.memory, selectSettings(getState()).memoryAutoArchiveSteps);
  const resolved = new Set(resolvedAnchorIds);
  return patchSession(sessionId, {
    memory: {
      ...current,
      archivedUpToSeq: Math.max(current.archivedUpToSeq, chapter.toSeq),
      chapters: [...current.chapters, chapter].sort((a, b) => a.fromSeq - b.fromSeq),
      anchors: [
        ...newAnchors,
        ...current.anchors.map((a) => (resolved.has(a.id) ? { ...a, resolved: true } : a)),
      ],
      updatedAt: Date.now(),
    },
  });
}

/**
 * Turns the oldest waiting messages into a chapter now. Without a preset no
 * model is asked. Undefined when nothing waits or the chat is being archived.
 */
export async function archiveNow(
  sessionId: string,
  preset: ApiPreset | null,
  onProgress?: (chars: number) => void
): Promise<IncrementalArchiveResult | undefined> {
  const now = getState();
  const { memoryAutoArchiveSteps: steps, smallModelConfig, modelPriceTable } = selectSettings(now);
  const session = now.sessions.find((s) => s.id === sessionId);
  if (!session || archiving.has(sessionId)) return undefined;
  archiving.add(sessionId);
  try {
    const memory = normalizeSessionMemory(session.memory, steps);
    const batchMessages = getArchiveCandidateMessages(await loadMessages(sessionId), memory).slice(0, memory.batchSize);
    if (!batchMessages.length) return undefined;
    const cardName = selectCardMap(now).get(session.cardId)?.name ?? session.title;
    const personaName = selectPersona(now)?.name || "旅人";
    const result = preset
      ? await runIncrementalMemoryArchive({
          apiPreset: resolveArchiveApiPreset(preset, smallModelConfig),
          cardName, personaName, batchMessages, onProgress,
          existingAnchors: memory.anchors,
          shortTermSteps: memory.shortTermSteps,
          priceTable: modelPriceTable,
        })
      : buildOfflineMemoryArchive(batchMessages, cardName, personaName);
    return (await addChapter(sessionId, result)) ? result : undefined;
  } finally {
    archiving.delete(sessionId);
  }
}

/** Turns older messages into a chapter once enough of them have piled up. */
export async function archiveWhenDue(sessionId: string, preset: ApiPreset): Promise<void> {
  const now = getState();
  const session = now.sessions.find((s) => s.id === sessionId);
  const persona = selectPersona(now);
  const { memoryAutoArchiveSteps: steps, smallModelConfig } = selectSettings(now);
  if (!session?.memory || !persona || archiving.has(sessionId)) return;
  const { memory } = session;
  if (!memory.enabled || !(memory.autoArchive || steps > 0)) return;
  const size = !memory.autoArchive && steps > 0 ? steps : memory.batchSize;
  const waiting = getArchiveCandidateMessages(await loadMessages(sessionId), memory);
  if (waiting.length < size) return;

  archiving.add(sessionId);
  try {
    const result = await runIncrementalMemoryArchive({
      apiPreset: resolveArchiveApiPreset(preset, smallModelConfig),
      cardName: selectCardMap(now).get(session.cardId)?.name ?? session.title,
      personaName: persona.name,
      batchMessages: waiting.slice(0, size),
      existingAnchors: memory.anchors,
      shortTermSteps: memory.shortTermSteps,
    });
    if (!(await addChapter(sessionId, result))) return;
    const { chapter, newAnchors } = result;
    notify(tr(
      `已归档第 ${chapter.fromSeq + 1} 至 ${chapter.toSeq + 1} 条消息，提取 ${newAnchors.length} 条细节。`,
      `Archived messages ${chapter.fromSeq + 1}–${chapter.toSeq + 1} and extracted ${newAnchors.length} details.`
    ));
  } catch {
    // The messages stay as they are. The next reply tries again.
  } finally {
    archiving.delete(sessionId);
  }
}

/** Asks OpenRouter what a reply really cost, once it knows, and refreshes the balance. */
export function settleCosts(
  preset: ApiPreset,
  target: { messageId: string; swipeId: string },
  usage: TokenUsage | undefined,
  generationId: string | undefined
): void {
  if (isOpenRouterPreset(preset) && preset.apiKey.trim()) {
    setTimeout(() => void refreshCredits(preset).catch(() => {}), 1200);
  }
  const known = usage?.costUsd !== undefined && !usage.isEstimatedCost && usage.providerName;
  if (preset.protocol !== "openrouter" || !generationId || known) return;
  setTimeout(async () => {
    try {
      const exact = await reconcileOpenRouterGeneration(
        generationId, preset.apiKey, usage, preset.model, selectSettings(getState()).modelPriceTable
      );
      const message = exact && (await db.messages.get(target.messageId));
      if (!exact || !message) return;
      const swipes = message.swipes.map((s) => (s.id === target.swipeId ? { ...s, usage: exact } : s));
      await db.messages.update(message.id, { swipes });
      setState((now) => ({
        messages: now.messages.map((m) => (m.id === message.id ? { ...m, swipes } : m)),
      }));
    } catch {
      // The usage from the stream, or the estimate, stays.
    }
  }, 1000);
}
