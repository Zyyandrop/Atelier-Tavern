import type { CharacterCard, ChatSession } from "../types/models";

export function groupChatSessions(sessions: ChatSession[], cards?: ReadonlyMap<string, CharacterCard>) {
  const groups = new Map<string, ChatSession[]>();
  for (const session of sessions) {
    const series = cards?.get(session.cardId)?.seriesName;
    const key = session.isGroup ? `group:${session.id}`
      : series ? `series:${series.toLowerCase()}` : `card:${session.cardId}`;
    const group = groups.get(key);
    if (group) group.push(session);
    else groups.set(key, [session]);
  }
  return [...groups.entries()];
}

export function groupCardsBySeries(cards: CharacterCard[]) {
  const groups = new Map<string, CharacterCard[]>();
  for (const card of cards) {
    const key = card.seriesName ? `series:${card.seriesName.toLowerCase()}` : `card:${card.id}`;
    const group = groups.get(key);
    if (group) group.push(card);
    else groups.set(key, [card]);
  }
  return [...groups.values()];
}
