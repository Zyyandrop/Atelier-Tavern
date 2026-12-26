import { createContext, useContext } from "react";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { computeSessionBillingSummary, formatMoney, type SessionBillingSummary } from "../../engine/billing";
import { groupContext, selectApiPreset, selectCardMap, selectSession, selectSettings } from "../../state/selectors";
import { derive, notify, type State } from "../../state/store";
import type { CharacterCard, ChatMessage, ModelPriceEntry, TokenUsage } from "../../types/models";
import { getLanguage, tr } from "../../ui";

export type RoomSheet =
  | { name: "reply" | "saves" | "costs" | "picture" | "autopilot" }
  | { name: "turn" | "request"; id: string };

/** What the parts of the room ask of it. The object never changes, so that turns do not render again. */
export interface RoomActions {
  open: (sheet: RoomSheet) => void;
  /** Shows the tools of a turn, or none */
  select: (id: string | null) => void;
  edit: (id: string | null) => void;
  /** Puts an offered action into the field */
  take: (text: string) => void;
  /** Sends a line, with the speaker chosen in a group */
  send: (text: string, usage?: TokenUsage) => void;
  /** The height is about to change by the reader's hand */
  pin: () => void;
  /** Down to the newest turn */
  toEnd: () => void;
}

export const RoomContext = createContext<RoomActions | null>(null);
export const useRoom = (): RoomActions => useContext(RoomContext)!;

/** True for anything being written: a reply or a drafted line. */
export const selectWriting = (s: State): boolean => s.stream !== null;
/** The turn a reply is written into: an id, "new", or "" when none is written here. */
export const selectReplyTarget = ({ stream, activeSessionId }: State): string =>
  stream?.kind === "reply" && stream.sessionId === activeSessionId ? (stream.messageId ?? "new") : "";
export const selectDrafting = ({ stream, activeSessionId }: State): boolean =>
  stream?.kind === "draft" && stream.sessionId === activeSessionId;

/** The connection can't answer yet. Null when it can. */
export const selectMissing = derive([selectApiPreset], (preset): "connection" | "key" | "model" | null =>
  !preset ? "connection"
    : presetNeedsApiKey(preset) && !preset.apiKey.trim() ? "key"
      : !preset.model.trim() ? "model"
        : null
);

/** Everyone who can speak in a group, and who is next in turn. */
export const selectSpeakers = derive(
  [selectSession, selectCardMap, (s) => s.messages],
  (session, cards, messages): { all: CharacterCard[]; next: CharacterCard } | null => {
    const group = session && groupContext(session, cards, messages);
    if (!group) return null;
    const all = [...new Map([...group.memberCards, ...group.worldCards].map((c) => [c.id, c])).values()];
    return { all, next: group.speakerCard };
  }
);

/** How a speaker is called where one chooses who goes on. The world itself speaks as the narrator. */
export function speakerLabel(card: CharacterCard, all: readonly CharacterCard[]): string {
  if (card.cardKind !== "world") return card.name;
  const narrator = tr("旁白", "Narrator");
  return all.filter((c) => c.cardKind === "world").length > 1 ? `${narrator} · ${card.name}` : narrator;
}

/** What a chat has cost: every version that was written, and the lines drafted for the player. */
export const costsOf = (messages: readonly ChatMessage[], prices: ModelPriceEntry[]): SessionBillingSummary =>
  computeSessionBillingSummary(
    messages.flatMap((m) =>
      m.swipes.flatMap((swipe) =>
        swipe.usage ? [{ ...m, role: "assistant" as const, swipes: [swipe], activeSwipeIndex: 0 }] : []
      )
    ),
    prices
  );

export const selectMoney = derive([selectSettings], ({ displayCurrency, currencyRates }) =>
  (usd: number | undefined, estimated?: boolean): string =>
    formatMoney(usd, displayCurrency, currencyRates, { estimated, compact: true })
);

export const dateTime = (at: number): string =>
  new Date(at).toLocaleString(getLanguage(), {
    ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Web views without the clipboard API
    const area = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    area.style.cssText = "position:fixed;opacity:0";
    (document.querySelector("dialog[open]") ?? document.body).append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    if (!done) return notify(tr("没能复制，请长按文字手动选取。", "Could not copy. Hold the text to select it."));
  }
  notify(tr("已复制。", "Copied."));
}
