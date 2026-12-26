import { groupCardsBySeries, groupChatSessions } from "../../engine/chat-session-groups";
import { stripHiddenForPreview } from "../../engine/regex-pipeline";
import { ATELIER_WORKSHOP_MARKER_TAG } from "../../engine/workshop-tags";
import { selectCardMap, selectSettings } from "../../state/selectors";
import { derive } from "../../state/store";
import type { CardKind, CharacterCard, ChatSession } from "../../types/models";

type Cards = ReadonlyMap<string, CharacterCard>;

/** Chats that belong together: of one card, of one series, or a single group chat. */
export interface ChatGroup {
  key: string;
  series?: string;
  latest: ChatSession;
  others: ChatSession[];
  /** Cards of the series that nobody has talked to yet */
  fresh: CharacterCard[];
}

const byTime = (a: ChatSession, b: ChatSession) => b.updatedAt - a.updatedAt;

export const selectChats = derive([(s) => s.sessions], (sessions) => [...sessions].sort(byTime));

export const selectChatGroups = derive([selectChats, selectCardMap], (chats, cards): ChatGroup[] => {
  const talked = new Set(chats.flatMap((s) => (s.isGroup ? [] : s.cardId)));
  return groupChatSessions(chats, cards).map(([key, [latest, ...others]]) => {
    const series = latest.isGroup ? undefined : cards.get(latest.cardId)?.seriesName;
    const members = series
      ? groupCardsBySeries([...cards.values()].filter((c) => c.seriesName?.toLowerCase() === series.toLowerCase()))[0]
      : [];
    return { key, series, latest, others, fresh: members.filter((c) => !talked.has(c.id)) };
  });
});

/** The last chat with each card. Group chats do not count. */
export const selectLastChats = derive([selectChats], (chats) => {
  const last = new Map<string, ChatSession>();
  for (const chat of chats) if (!chat.isGroup && !last.has(chat.cardId)) last.set(chat.cardId, chat);
  return last;
});

/** All cards, those played or changed last first. */
export const selectShelf = derive([(s) => s.cards, selectLastChats], (cards, last) => {
  const used = (card: CharacterCard) => Math.max(card.updatedAt, last.get(card.id)?.updatedAt ?? 0);
  return [...cards].sort((a, b) => used(b) - used(a));
});

/** One entry for each card without a series and for each series, characters apart from worlds. */
export const selectTiles = derive([selectShelf], (shelf) => {
  const tiles = groupCardsBySeries(shelf);
  const isWorld = (tile: CharacterCard[]) => tile.every((card) => card.cardKind === "world");
  return { people: tiles.filter((t) => !isWorld(t)), worlds: tiles.filter(isWorld) };
});

export const seriesMembers = (shelf: readonly CharacterCard[], name: string): CharacterCard[] =>
  groupCardsBySeries(shelf.filter((c) => c.seriesName?.toLowerCase() === name.toLowerCase()))[0] ?? [];

/* Search */

export interface Filter {
  kind?: CardKind;
  series?: string;
  tag?: string;
}

const cardText = (card?: CharacterCard): string =>
  card ? [card.name, card.seriesName, card.species, card.tagline, card.creator, ...card.tags].join("\n") : "";

const chatCards = (chat: ChatSession, cards: Cards): CharacterCard[] =>
  [chat.cardId, ...(chat.isGroup ? [...(chat.memberCardIds ?? []), ...(chat.worldCardIds ?? [])] : [])].flatMap(
    (id) => cards.get(id) ?? []
  );

const fits = (card: CharacterCard, { kind, series, tag }: Filter): boolean =>
  (!kind || card.cardKind === kind) &&
  (!series || card.seriesName?.toLowerCase() === series.toLowerCase()) &&
  (!tag || card.tags.some((t) => t.toLowerCase() === tag.toLowerCase()));

/** Every word has to appear somewhere. */
export function search(
  query: string,
  filter: Filter,
  { chats, shelf, cards }: { chats: readonly ChatSession[]; shelf: readonly CharacterCard[]; cards: Cards }
): { chats: ChatSession[]; cards: CharacterCard[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (text: string) => {
    const low = text.toLowerCase();
    return words.every((word) => low.includes(word));
  };
  return {
    cards: shelf.filter((card) => fits(card, filter) && has(cardText(card))),
    chats: chats.filter((chat) => {
      const taking = chatCards(chat, cards);
      return (
        (!Object.keys(filter).length || taking.some((card) => fits(card, filter))) &&
        has([chat.title, chat.branchLabel, chat.lastMessagePreview, ...taking.map(cardText)].join("\n"))
      );
    }),
  };
}

/** What there is to filter by, the most common first. */
export const selectFacets = derive([selectShelf, selectSettings], (shelf, { workshopTag }) => {
  const series = new Map<string, string>();
  const tags = new Map<string, { name: string; count: number }>();
  const technical = new Set([ATELIER_WORKSHOP_MARKER_TAG, workshopTag.toLowerCase()]);
  for (const card of shelf) {
    if (card.seriesName) series.set(card.seriesName.toLowerCase(), card.seriesName);
    for (const name of new Set(card.tags)) {
      const key = name.toLowerCase();
      if (technical.has(key)) continue;
      const tag = tags.get(key);
      if (tag) tag.count++;
      else tags.set(key, { name, count: 1 });
    }
  }
  const worlds = shelf.filter((card) => card.cardKind === "world").length;
  return {
    kinds: worlds > 0 && worlds < shelf.length,
    series: [...series.values()].slice(0, 12),
    // A tag that every card has tells nothing.
    tags: [...tags.values()]
      .filter((tag) => tag.count < shelf.length)
      .sort((a, b) => b.count - a.count)
      .slice(0, 16)
      .map((tag) => tag.name),
  };
});

/* Words for a chat */

/** The last line of a chat, without what the player should not see. */
export const lastLine = (chat: ChatSession, card?: CharacterCard): string =>
  stripHiddenForPreview(chat.lastMessagePreview ?? "") || card?.tagline || "";

/** What tells this chat from others of the same card: its storyline or the name the player gave it. */
export function ownTitle(chat: ChatSession, card?: CharacterCard): string {
  const rest = card && chat.title.startsWith(card.name) ? chat.title.slice(card.name.length) : chat.title;
  return rest.replace(/^[\s·:：—-]+/, "").trim().replace(/^[（(](.*)[)）]$/, "$1");
}

export const branchName = (chat: ChatSession): string | undefined =>
  chat.forkedFromSessionId ? chat.branchLabel || "" : undefined;
