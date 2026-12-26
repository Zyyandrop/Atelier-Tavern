import { db, makeId } from "../db/database";
import { REGEX_PLACEMENT } from "../engine/st-regex";
import type { ChatMessage } from "../types/models";
import { tr } from "../ui/language";
import { applyStoredRegex, substituteFor } from "./runtime";
import { selectCard, selectSession } from "./selectors";
import { getState, notify, setState } from "./store";

const find = (id: string) => getState().messages.find((m) => m.id === id);

async function patchMessage(id: string, patch: Partial<ChatMessage>): Promise<void> {
  await db.messages.update(id, patch);
  setState((now) => ({ messages: now.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
}

/** Turns to another version of a message. */
export async function swipeMessage(id: string, delta: number): Promise<void> {
  const target = find(id);
  const count = target?.swipes.length ?? 0;
  if (target && count > 1) {
    await patchMessage(id, { activeSwipeIndex: (target.activeSwipeIndex + delta + count) % count });
  }
}

export async function editMessage(id: string, text: string): Promise<void> {
  const target = find(id);
  const session = selectSession(getState());
  if (!target || !session) return;
  const content = await applyStoredRegex(
    text,
    target.role === "user" ? REGEX_PLACEMENT.USER_INPUT : REGEX_PLACEMENT.AI_OUTPUT,
    session,
    target.speakerName ?? "",
    { isEdit: true, depth: getState().messages.length - 1 - getState().messages.indexOf(target) }
  );
  await patchMessage(id, {
    swipes: target.swipes.map((s, i) => (i === target.activeSwipeIndex ? { ...s, content } : s)),
  });
}

export async function deleteMessage(id: string): Promise<void> {
  await db.messages.delete(id);
  setState((now) => ({ messages: now.messages.filter((m) => m.id !== id) }));
}

/** Deletes everything after this message. */
export async function truncateAfter(id: string): Promise<void> {
  const target = find(id);
  if (!target) return;
  const later = getState().messages.filter((m) => m.seq > target.seq);
  if (!later.length) return;
  await db.messages.bulkDelete(later.map((m) => m.id));
  setState((now) => ({ messages: now.messages.filter((m) => m.seq <= target.seq) }));
  notify(tr(`已删除之后的 ${later.length} 条消息。`, `Deleted the ${later.length} messages after it.`));
}

/** Hides a message from the model, or shows it again. It stays in the chat. */
export async function toggleExcluded(id: string): Promise<void> {
  const target = find(id);
  if (!target) return;
  const excludedFromContext = !target.excludedFromContext;
  await patchMessage(id, { excludedFromContext });
  notify(excludedFromContext
    ? tr("这条不再发给模型，仍留在聊天记录里。", "No longer sent to the model. It stays in the chat.")
    : tr("这条恢复发给模型。", "Sent to the model again."));
}

/** Adds an opening to the first message as another version and turns to it. */
export async function addGreeting(text: string): Promise<void> {
  const now = getState();
  const card = selectCard(now);
  const first = now.messages.find((m) => m.seq === 0 && m.role === "assistant");
  if (!first || !card) {
    notify(tr("这段对话没有开场白可以替换。", "This chat has no opening to add to."));
    return;
  }
  const content = substituteFor(now, selectSession(now), card.name)(text);
  await patchMessage(first.id, {
    swipes: [...first.swipes, { id: makeId("sw"), content, createdAt: Date.now() }],
    activeSwipeIndex: first.swipes.length,
  });
  notify(tr("已加到第一条消息，左右翻页可以切换。", "Added to the first message. Swipe to switch."));
}
