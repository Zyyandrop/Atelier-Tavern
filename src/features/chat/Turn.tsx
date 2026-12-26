import { memo, useContext, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useFeature } from "../../modes/features";
import type { CharacterCard, ChatMessage } from "../../types/models";
import { cx, Tag, useGlide, useUiLanguage } from "../../ui";
import { DisplayContext, showPlayerLine, showReply } from "./display";
import { HiddenNotes, Reasoning, SmallPrint, Sources, StatePanels, ToolActivity } from "./extras";
import { land } from "./flight";
import { LiveBody } from "./LiveTurn";
import { Offers, Speaker } from "./parts";
import { Prose } from "./prose";
import { useRoom } from "./room";
import { TurnEditor } from "./TurnEditor";
import { TurnMore, TurnTools } from "./TurnTools";

const isControl = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest("button, a, input, textarea, summary, .fragment, .disclosure-body"));

/** Whether a story begins with enough plain prose for a large first letter beside two lines, and in which script. */
function openingOf(text: string): "latin" | "han" | undefined {
  const [start] = text.trimStart().split("\n", 1);
  if (/[<`]/.test(start)) return undefined;
  if (/^[A-Za-z\u00c0-\u024f]/.test(start)) return start.length >= 170 ? "latin" : undefined;
  return /^[\u4e00-\u9fff]/.test(start) && start.length >= 80 ? "han" : undefined;
}

export interface TurnProps {
  message: ChatMessage;
  /** The card that speaks. None for the player */
  card: CharacterCard | null;
  name: string;
  /** The same speaker as in the turn before */
  follows: boolean;
  last: boolean;
  /** The first of the chat */
  first?: boolean;
  /** Steps from the end, when a script asks for it */
  depth?: number;
  selected: boolean;
  editing: boolean;
  /** A reply is being written here: in place of the text, or at its end */
  writing: "" | "version" | "extend";
}

export const Turn = memo(function Turn({ message, card, name, follows, last, first, depth, selected, editing, writing }: TurnProps) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const rules = useContext(DisplayContext);
  const [near, setNear] = useState(false);
  const showsFloor = useFeature("chat.floor");
  const swipe = message.swipes[message.activeSwipeIndex] ?? message.swipes[0];
  const player = message.role === "user";
  const content = swipe?.content ?? "";
  const shown = useMemo(
    () => player
      ? { cleanNarrative: showPlayerLine(content, rules, name, depth), hiddenNotes: [], stateBlocks: [], actionChoices: [] }
      : showReply(content, rules, name, depth),
    [content, player, rules, name, depth]
  );
  const opening = first && !player ? openingOf(shown.cleanNarrative) : undefined;
  const article = useRef<HTMLElement>(null);
  // Another version of the reply is longer or shorter. While one is being written it grows by itself
  const body = useRef<HTMLDivElement>(null), version = useRef(message.activeSwipeIndex);
  if (!writing && !editing) version.current = message.activeSwipeIndex;
  useGlide(body, version.current);
  useLayoutEffect(() => {
    if (player) land(article.current);
    // Only when the turn appears
  }, []);
  if (!swipe) return null;

  const tap = (e: MouseEvent) => {
    // A mouse has the tools at the foot; a finger taps the turn for them.
    if ((e.nativeEvent as globalThis.PointerEvent).pointerType === "mouse" || isControl(e.target)) return;
    if (window.getSelection()?.toString()) return;
    room.select(selected ? null : message.id);
  };
  const tools = !editing && !writing && (selected || near || (last && !player));

  return (
    <article
      ref={article}
      className={cx(
        "turn", player ? "turn-player" : "turn-reply", follows && "is-following", last && "is-last",
        selected && "is-selected", message.excludedFromContext && "is-excluded",
        opening && "is-opening", opening === "latin" && "is-latin"
      )}
      data-turn={message.id}
      onClick={editing ? undefined : tap}
      onPointerEnter={(e) => e.pointerType === "mouse" && setNear(true)}
      onPointerLeave={() => setNear(false)}
      onFocus={(e) => e.target.matches(":focus-visible") && setNear(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setNear(false)}
    >
      <Speaker card={player ? null : card} name={name} onClick={() => room.open({ name: "turn", id: message.id })}>
        {card?.cardKind === "world" && !player && <span className="turn-mark">{t("旁白", "Narrator")}</span>}
        {message.excludedFromContext && <Tag>{t("不发给模型", "Kept from the model")}</Tag>}
        {showsFloor && <span className="turn-mark figure">#{message.seq + 1}</span>}
        {!editing && !writing && !(last && !player) && <TurnMore className="turn-more" message={message} name={name} text={shown.cleanNarrative} />}
      </Speaker>
      <div className="turn-body" ref={body}>
        {editing ? (
          <TurnEditor message={message} text={content} />
        ) : writing === "version" ? (
          <LiveBody />
        ) : (
          <>
            {!player && (
              <>
                <ToolActivity items={swipe.toolActivities} />
                <Reasoning text={swipe.thinking} name={name} />
                <HiddenNotes notes={shown.hiddenNotes} />
              </>
            )}
            <Prose text={shown.cleanNarrative} />
            {writing === "extend" && <LiveBody />}
            {!player && (
              <>
                <Sources items={swipe.webCitations} />
                <StatePanels blocks={shown.stateBlocks} last={last} />
                {last && !writing && <Offers choices={shown.actionChoices} />}
                <SmallPrint swipe={swipe} />
              </>
            )}
          </>
        )}
      </div>
      <div className="turn-dock">
        {tools && <TurnTools message={message} name={name} text={shown.cleanNarrative} last={last} floating={selected} />}
      </div>
    </article>
  );
});
