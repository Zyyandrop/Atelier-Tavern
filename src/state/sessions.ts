import { db, makeId } from "../db/database";
import { isSealedCard, resolveRuntimeCardBundle } from "../engine/card-crypto";
import { evaluateMacros } from "../engine/macros";
import { normalizeSessionMemory } from "../engine/memory-utils";
import { stripHiddenForPreview } from "../engine/regex-pipeline";
import { getRegexedString, REGEX_PLACEMENT, selectActiveScripts } from "../engine/st-regex";
import type {
  CharacterCard,
  ChatCheckpoint,
  ChatMessage,
  ChatSession,
  SessionMemoryState,
  StorylineItem,
} from "../types/models";
import { tr } from "../ui/language";
import { loadMessages, patchSession, reloadAll, updateSettings } from "./data";
import { openDetail } from "./navigation";
import {
  activeText,
  selectAllowedRegexOwners,
  selectCard,
  selectCardMap,
  selectPersona,
  selectPromptPreset,
  selectSession,
  selectStoryline,
} from "./selectors";
import { AUTOPILOT_OFF, errorText, getState, notify, setState, withDetail } from "./store";

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const emptyLoreState = () => ({ stickyRemaining: {}, cooldownRemaining: {} });

/** What belongs to the room one leaves: the line being typed, errors, the autopilot. */
const leaveRoom = () => ({ composer: "", generationError: null, autopilot: AUTOPILOT_OFF });

export async function openSession(id: string): Promise<void> {
  const same = getState().activeSessionId === id;
  // Read first, so that the room opens with its last page instead of an empty one.
  const messages = same ? getState().messages : await loadMessages(id);
  await openDetail("chat", () => {
    if (!same) setState({ activeSessionId: id, messages, ...leaveRoom() });
  });
}

async function enterNew(session: ChatSession, messages: ChatMessage[]): Promise<void> {
  await db.transaction("rw", [db.sessions, db.messages], async () => {
    await db.sessions.put(session);
    await db.messages.bulkPut(messages);
  });
  setState(leaveRoom());
  await reloadAll(session.id);
  await openDetail("chat");
}

/** The first message, with macros filled in and the scripts for replies applied. */
function renderGreeting(text: string, card: CharacterCard, cardIds: Set<string>): string {
  const now = getState();
  const macros = (raw: string) =>
    evaluateMacros(raw, {
      userName: selectPersona(now)?.name || "旅人",
      charName: card.name,
      variables: {},
    }).text;
  const scripts = selectActiveScripts(now.regexScripts, {
    cardIds,
    presetId: selectPromptPreset(now)?.id,
    allowed: selectAllowedRegexOwners(now),
  });
  return getRegexedString(macros(text), REGEX_PLACEMENT.AI_OUTPUT, scripts, macros, {
    characterOverride: card.name,
  });
}

const openCard = async (card: CharacterCard): Promise<CharacterCard> =>
  isSealedCard(card) ? (await resolveRuntimeCardBundle(card, [], [])).card : card;

export async function startSession(card: CharacterCard, storyline?: StorylineItem): Promise<void> {
  let opened: CharacterCard;
  try {
    opened = await openCard(card);
  } catch (err) {
    notify(errorText(err));
    return;
  }
  const now = Date.now();
  const greetings = (
    storyline
      ? [storyline.firstMes || opened.firstMes]
      : [opened.firstMes, ...opened.alternateGreetings]
  )
    .filter((text) => text?.trim())
    .map((text) => renderGreeting(text, card, new Set([card.id])));
  const session: ChatSession = {
    id: makeId("sess"),
    cardId: card.id,
    activeStorylineId: storyline?.id,
    personaId: selectPersona(getState())?.id ?? "",
    title: storyline ? `${card.name} · ${storyline.title}` : card.name,
    branchLabel: storyline ? `SL-${storyline.sortOrder}` : "主线",
    lastMessagePreview: stripHiddenForPreview(greetings[0] || card.tagline),
    variables: {},
    lorebookState: emptyLoreState(),
    createdAt: now,
    updatedAt: now,
  };
  await enterNew(session, greetings.length ? [firstMessage(session.id, card, greetings, now)] : []);
}

function firstMessage(sessionId: string, card: CharacterCard, texts: string[], createdAt: number): ChatMessage {
  return {
    id: makeId("msg"),
    sessionId,
    role: "assistant",
    speakerCardId: card.id,
    speakerName: card.name,
    seq: 0,
    activeSwipeIndex: 0,
    createdAt,
    swipes: texts.map((content, i) => ({ id: makeId(`sw${i}`), content, createdAt })),
  };
}

export interface GroupOptions {
  title: string;
  memberCardIds: string[];
  worldCardIds: string[];
}

export async function startGroup({ title, memberCardIds, worldCardIds }: GroupOptions): Promise<void> {
  const lead = selectCardMap(getState()).get(worldCardIds[0] ?? memberCardIds[0]);
  if (!lead) return;
  const now = Date.now();
  const opened = await openCard(lead).catch(() => null);
  const intro = opened?.firstMes
    ? renderGreeting(opened.firstMes, lead, new Set([...memberCardIds, ...worldCardIds]))
    : `群聊「${title}」已建立。各位角色已就位，随时可点名发言或自由推进剧情。`;
  const session: ChatSession = {
    id: makeId("grp"),
    cardId: lead.id,
    isGroup: true,
    memberCardIds,
    worldCardIds,
    personaId: selectPersona(getState())?.id ?? "",
    title,
    branchLabel: "群像情景",
    lastMessagePreview: stripHiddenForPreview(intro),
    variables: {},
    lorebookState: emptyLoreState(),
    createdAt: now,
    updatedAt: now,
  };
  await enterNew(session, [firstMessage(session.id, lead, [intro], now)]);
  notify(tr(
    `已创建群聊「${title}」（${memberCardIds.length} 位角色，${worldCardIds.length} 个世界）`,
    `Created “${title}” with ${memberCardIds.length} characters and ${worldCardIds.length} worlds.`
  ));
}

/** Starts the same chat from the beginning. The old one stays in the list. */
export async function restartSession(): Promise<void> {
  const now = getState();
  const session = selectSession(now);
  const card = selectCard(now);
  if (!session || !card) return;
  if (session.isGroup) {
    await startGroup({
      title: `${session.title}（新局）`,
      memberCardIds: session.memberCardIds ?? [],
      worldCardIds: session.worldCardIds ?? [],
    });
    return;
  }
  await startSession(card, selectStoryline(now) ?? undefined);
  notify(tr(`已为「${card.name}」新开一局，旧对话还在列表里。`, `Started a new chat with ${card.name}. The old one is still in the list.`));
}

export async function deleteSession(id: string): Promise<void> {
  const open = id === getState().activeSessionId;
  await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
    await db.sessions.delete(id);
    await db.chatAppearances.delete(id);
    await db.messages.where("sessionId").equals(id).delete();
  });
  if (open) setState((s) => ({ ...leaveRoom(), detail: withDetail(s, "chat", false) }));
  await reloadAll();
  notify(tr("已删除这段对话。", "Deleted the chat."));
}

/** Keeps a story direction for this chat. */
export async function saveStoryDirection(direction: string): Promise<void> {
  const session = selectSession(getState());
  if (!session) return;
  const storyDirection = direction.trim().slice(0, 4000) || undefined;
  if (!(await patchSession(session.id, { storyDirection }))) {
    throw new Error(tr("对话已关闭", "This chat has been closed."));
  }
}

export async function saveMemory(memory: SessionMemoryState): Promise<void> {
  const session = selectSession(getState());
  if (session) await patchSession(session.id, { memory, updatedAt: Date.now() });
}

/** How often old messages become a chapter: for new chats and for the open one. 0 = only by hand. */
export async function setMemorySteps(steps: number): Promise<void> {
  await updateSettings({ memoryAutoArchiveSteps: steps });
  const session = selectSession(getState());
  if (!session) return;
  const memory = normalizeSessionMemory(session.memory, steps);
  await patchSession(session.id, {
    memory: { ...memory, autoArchive: steps > 0, batchSize: steps > 0 ? steps : memory.batchSize },
  });
}

/* Branches and checkpoints */

async function branch(session: ChatSession, messages: ChatMessage[]): Promise<void> {
  const from = session.forkedFromSessionId as string;
  await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
    await db.sessions.put(session);
    await db.messages.bulkPut(messages.map((m) => ({ ...m, id: makeId("msg"), sessionId: session.id })));
    const appearance = await db.chatAppearances.get(from);
    if (appearance) await db.chatAppearances.put({ ...appearance, sessionId: session.id });
  });
  setState(leaveRoom());
  await reloadAll(session.id);
}

/** A new chat that shares the story up to this message. */
export async function branchFromMessage(messageId: string): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  const target = messages.find((m) => m.id === messageId);
  if (!session || !target) return;
  const now = Date.now();
  const isEarlier = messages.some((m) => m.seq > target.seq);
  const checkpoint = isEarlier ? session.checkpoints?.find((c) => c.lastSeq === target.seq) : undefined;
  const { memory } = session;
  const chapters = memory?.chapters.filter((c) => c.toSeq <= target.seq) ?? [];
  await branch(
    {
      ...session,
      id: makeId("sess"),
      branchLabel: tr(`分支 #${target.seq + 1}`, `Branch #${target.seq + 1}`),
      forkedFromSessionId: session.id,
      lastMessagePreview: stripHiddenForPreview(activeText(target)),
      checkpoints: [],
      ...(isEarlier && {
        // What came after this message has not happened in the branch.
        variables: checkpoint?.variablesSnapshot ?? {},
        lorebookState: checkpoint?.lorebookStateSnapshot ?? emptyLoreState(),
        memory: memory && {
          ...memory,
          chapters,
          archivedUpToSeq: chapters.reduce((seq, c) => Math.max(seq, c.toSeq), -1),
          shortTermSteps: memory.shortTermSteps?.filter((s) => s.seq <= target.seq),
          anchors: memory.anchors.filter((a) => a.sourceSeq !== undefined && a.sourceSeq <= target.seq),
        },
      }),
      createdAt: now,
      updatedAt: now,
    },
    messages.filter((m) => m.seq <= target.seq)
  );
  notify(tr(`已从第 ${target.seq + 1} 条消息创建新分支。`, `Created a branch from message ${target.seq + 1}.`));
}

const MAX_CHECKPOINTS = 30;

export async function saveCheckpoint(name?: string, upToMessageId?: string): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  if (!session) return;
  const upTo = messages.find((m) => m.id === upToMessageId);
  const kept = upTo ? messages.filter((m) => m.seq <= upTo.seq) : messages;
  const last = kept.at(-1);
  if (!last) {
    notify(tr("还没有可以存档的消息。", "There is nothing to save yet."));
    return;
  }
  const existing = session.checkpoints ?? [];
  const checkpoint: ChatCheckpoint = {
    id: makeId("cp"),
    name: name?.trim() || tr(`存档 ${existing.length + 1}（到第 ${last.seq + 1} 条）`, `Save ${existing.length + 1} (up to message ${last.seq + 1})`),
    createdAt: Date.now(),
    messageCount: kept.length,
    lastSeq: last.seq,
    previewText: stripHiddenForPreview(activeText(last)).slice(0, 120),
    messagesSnapshot: copy(kept),
    variablesSnapshot: copy(session.variables ?? {}),
    lorebookStateSnapshot: copy(session.lorebookState ?? emptyLoreState()),
  };
  await patchSession(session.id, { checkpoints: [checkpoint, ...existing].slice(0, MAX_CHECKPOINTS) });
  notify(tr(`已存档「${checkpoint.name}」`, `Saved “${checkpoint.name}”`));
}

const findCheckpoint = (id: string) => {
  const session = selectSession(getState());
  return { session, checkpoint: session?.checkpoints?.find((c) => c.id === id) };
};

const restoredState = (checkpoint: ChatCheckpoint) => ({
  variables: copy(checkpoint.variablesSnapshot ?? {}),
  lorebookState: copy(checkpoint.lorebookStateSnapshot ?? emptyLoreState()),
  lastMessagePreview: checkpoint.previewText,
  updatedAt: Date.now(),
});

/** Goes back to a checkpoint. What came after it is replaced. */
export async function loadCheckpoint(id: string): Promise<void> {
  const { session, checkpoint } = findCheckpoint(id);
  if (!session || !checkpoint) return;
  await db.transaction("rw", [db.sessions, db.messages], async () => {
    await db.messages.where("sessionId").equals(session.id).delete();
    await db.messages.bulkPut(checkpoint.messagesSnapshot.map((m) => ({ ...m, sessionId: session.id })));
    await db.sessions.update(session.id, restoredState(checkpoint));
  });
  setState(leaveRoom());
  await reloadAll(session.id);
  notify(tr(`已回到「${checkpoint.name}」`, `Back at “${checkpoint.name}”`));
}

export async function branchFromCheckpoint(id: string): Promise<void> {
  const { session, checkpoint } = findCheckpoint(id);
  if (!session || !checkpoint) return;
  await branch(
    {
      ...session,
      ...restoredState(checkpoint),
      id: makeId("sess"),
      branchLabel: tr(`读档 · ${checkpoint.name.slice(0, 12)}`, `Save · ${checkpoint.name.slice(0, 12)}`),
      forkedFromSessionId: session.id,
      checkpoints: [],
      createdAt: Date.now(),
    },
    checkpoint.messagesSnapshot
  );
  notify(tr(`已从「${checkpoint.name}」开出新分支，原进度还在。`, `Opened a branch from “${checkpoint.name}”.`));
}

export async function deleteCheckpoint(id: string): Promise<void> {
  const { session } = findCheckpoint(id);
  if (!session) return;
  await patchSession(session.id, { checkpoints: session.checkpoints?.filter((c) => c.id !== id) });
}
