import { useContext, useEffect, useRef, useState } from "react";
import { useMode } from "../../modes/features";
import { useStore, type Stream } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { useUiLanguage } from "../../ui";
import { DisplayContext, showUnfinished } from "./display";
import { HiddenNotes, Reasoning, StatePanels, ToolActivity } from "./extras";
import { Offers, Speaker } from "./parts";
import { Prose } from "./prose";

const EMPTY = { cleanNarrative: "", hiddenNotes: [], stateBlocks: [], actionChoices: [] };

/**
 * The text as it grows, ready to be shown. Long replies and slow scripts take
 * longer than a frame: then it rests in proportion, and the page stays quick.
 */
function useUnfinished(text: string, name: string) {
  const rules = useContext(DisplayContext);
  const [shown, setShown] = useState<ReturnType<typeof showUnfinished>>(EMPTY);
  const latest = useRef({ text, name });
  latest.current = { text, name };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restUntil = useRef(0);
  useEffect(() => {
    if (timer.current) return;
    const run = () => {
      timer.current = undefined;
      const start = performance.now();
      setShown(latest.current.text ? showUnfinished(latest.current.text, rules, latest.current.name) : EMPTY);
      const cost = performance.now() - start;
      restUntil.current = start + (cost > 4 ? cost * 5 : 0);
    };
    const wait = restUntil.current - performance.now();
    if (wait <= 0) run();
    else timer.current = setTimeout(run, wait);
  }, [text, rules]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return shown;
}

/** Tells that something happens before the first words come. */
function Waiting({ stream }: { stream: Stream }) {
  const { t, language } = useUiLanguage();
  const mode = useMode();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = () => setSeconds(Math.floor((Date.now() - stream.startedAt) / 1000));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [stream.startedAt]);
  const thinking = Boolean(stream.thinking);
  return (
    <p className="thinking" role="status">
      <span className="thinking-mark" aria-hidden><i /><i /><i /></span>
      <span>
        {seconds >= 15 && !thinking
          ? t("对方还没有开始写。大模型有时要等一会儿，也可以停下来重试。", "Nothing yet. Large models can take a while. You can also stop and try again.")
          : thinking ? t("正在构思", "Thinking it over") : t("正在等第一句话", "Waiting for the first words")}
      </span>
      {(seconds >= 3 || mode === "dev") && (
        <span className="figure" aria-hidden>
          {t(`${seconds} 秒`, `${seconds} s`)}
          {mode === "dev" && thinking && t(` · ${stream.thinking.length.toLocaleString(language)} 字`, ` · ${stream.thinking.length.toLocaleString(language)} characters`)}
        </span>
      )}
    </p>
  );
}

/** The reply being written. The only part of the room that renders with every piece of text. */
export function LiveBody() {
  const stream = useStore((s) => s.stream);
  const shown = useUnfinished(stream?.text ?? "", stream?.speakerName ?? "");
  if (stream?.kind !== "reply") return null;
  return (
    <>
      <ToolActivity items={stream.tools} />
      <Reasoning text={stream.thinking} name={stream.speakerName} live={!stream.text} />
      <HiddenNotes notes={shown.hiddenNotes} />
      {shown.cleanNarrative.trim() ? <Prose text={shown.cleanNarrative} live /> : <Waiting stream={stream} />}
      <StatePanels blocks={shown.stateBlocks} last />
      <Offers choices={shown.actionChoices} live />
    </>
  );
}

/** A new reply, before it is a message. */
export function LiveTurn({ card }: { card: CharacterCard | null }) {
  const name = useStore((s) => s.stream?.speakerName ?? "");
  const cards = useStore((s) => s.cards);
  const speaker = card?.name === name ? card : (cards.find((c) => c.name === name) ?? card);
  return (
    <article className="turn turn-reply is-last is-live" aria-busy>
      <Speaker card={speaker} name={name} />
      <div className="turn-body"><LiveBody /></div>
      <div className="turn-dock" />
    </article>
  );
}
