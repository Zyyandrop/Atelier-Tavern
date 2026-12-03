import type { ChatSession } from "../types/models";

export function groupChatSessions(sessions: ChatSession[]) {
  const groups = new Map<string, ChatSession[]>();
  for (const session of sessions) {
    const key = session.isGroup ? `group:${session.id}` : `card:${session.cardId}`;
    const group = groups.get(key);
    if (group) group.push(session);
    else groups.set(key, [session]);
  }
  return [...groups.entries()];
}
