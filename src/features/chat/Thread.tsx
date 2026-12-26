import { useEffect, useImperativeHandle, type Ref } from "react";
import { ArrowDown } from "lucide-react";
import { selectCard, selectCardMap, selectPersona } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { CharacterCard, ChatMessage } from "../../types/models";
import { Button, useUiLanguage } from "../../ui";
import { DisplayContext, useDisplayRules } from "./display";
import { LiveTurn } from "./LiveTurn";
import { selectReplyTarget } from "./room";
import { Trouble, Unanswered } from "./Trouble";
import { Turn } from "./Turn";
import { useReading } from "./useReading";

export interface ThreadHandle {
  show: (messageId: string) => HTMLElement | null;
  pin: () => void;
  keep: (messageId: string) => void;
  toEnd: () => void;
}

export function Thread({ sessionId, selected, editing, speakerId, onAway, ref }: {
  sessionId: string;
  selected: string | null;
  editing: string | null;
  speakerId?: string;
  /** Whether the reader is further up */
  onAway: (away: boolean) => void;
  ref: Ref<ThreadHandle>;
}) {
  const { t } = useUiLanguage();
  const messages = useStore((s) => s.messages);
  const card = useStore(selectCard);
  const cards = useStore(selectCardMap);
  const persona = useStore(selectPersona);
  const target = useStore(selectReplyTarget);
  const extending = useStore((s) => Boolean(s.stream?.extends));
  const error = useStore((s) => s.generationError);
  const rules = useDisplayRules();
  const last = messages.at(-1);
  // Only what is written at the end moves the page.
  const { box, inner, from, away, toEnd, pin, keep, show } = useReading(
    sessionId, messages, target === "new" || (target !== "" && target === last?.id), editing
  );
  useImperativeHandle(ref, () => ({
    show: (id) => show(id, messages.findIndex((m) => m.id === id)), pin, keep, toEnd,
  }), [messages, show, pin, keep, toEnd]);
  useEffect(() => onAway(away), [away, onAway]);

  const speakerOf = (m: ChatMessage): CharacterCard | null =>
    m.role === "user" ? null : ((m.speakerCardId && cards.get(m.speakerCardId)) || card);
  const nameOf = (m: ChatMessage, speaker: CharacterCard | null) =>
    m.role === "user" ? m.speakerName || persona?.name || t("旅人", "Traveler") : m.speakerName || speaker?.name || "";
  const expected = (speakerId && cards.get(speakerId)) || card;

  return (
    <DisplayContext value={rules}>
      <div className="thread" ref={box} tabIndex={-1} data-flow="fade">
        <div className="thread-inner" ref={inner} role="log" aria-live="off">
          {messages.slice(from).map((m, i) => {
            const before = messages[from + i - 1];
            const speaker = speakerOf(m);
            return (
              <Turn
                key={m.id}
                message={m}
                card={speaker}
                name={nameOf(m, speaker)}
                follows={before?.role === m.role && before.speakerCardId === m.speakerCardId && before.speakerName === m.speakerName}
                last={m === last && target !== "new"}
                first={from + i === 0}
                depth={rules.usesDepth ? messages.length - 1 - from - i : undefined}
                selected={selected === m.id}
                editing={editing === m.id}
                writing={target !== m.id ? "" : extending ? "extend" : "version"}
              />
            );
          })}
          {target === "new" && <LiveTurn card={expected} />}
          {error && !target && <Trouble error={error} />}
          {!error && !target && last?.role === "user" && <Unanswered speakerId={speakerId} name={expected?.name ?? ""} />}
        </div>
      </div>
      {away && !editing && (
        <Button className="to-end" size="small" icon={<ArrowDown />} onClick={toEnd}>
          {target ? t("正在写新的", "New text below") : t("回到最新", "To the end")}
        </Button>
      )}
    </DisplayContext>
  );
}
