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
  // 系列内部按 seriesOrder（工坊导入或发布时记下的阅读顺序）排；没有顺序的卡保持原来的相对位置。
  return [...groups.values()].map((group) =>
    group.length > 1 && group.some((card) => card.seriesOrder !== undefined)
      ? [...group].sort((a, b) => (a.seriesOrder ?? Number.MAX_SAFE_INTEGER) - (b.seriesOrder ?? Number.MAX_SAFE_INTEGER))
      : group
  );
}
