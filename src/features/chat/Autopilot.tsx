import { useEffect, useState } from "react";
import { FastForward, Play, Square, X } from "lucide-react";
import { transformMessageForDisplay } from "../../engine/regex-pipeline";
import { useFeature } from "../../modes/features";
import { autopilotNow, resumeAutopilot, setAutopilot, stopFromPlayer } from "../../state/autopilot";
import { activeText, selectLastMessage, selectSettings } from "../../state/selectors";
import { derive, setState, useStore, type AutopilotState } from "../../state/store";
import type { AutopilotMove } from "../../types/models";
import { Button, IconButton, tr, useUiLanguage } from "../../ui";
import { selectDrafting, selectMissing, selectMoney, useRoom } from "./room";

export const MOVES: ReadonlyArray<{ id: AutopilotMove; name: () => string; about: () => string }> = [
  {
    id: "write",
    name: () => tr("替我写，再发送", "Write my line and send it"),
    about: () => tr("AI 用你的口吻写一句，发出去，再写对方的回应。", "The AI writes a line in your voice, sends it, and then writes the answer."),
  },
  {
    id: "choose",
    name: () => tr("替我选一个行动", "Pick one of the offered actions"),
    about: () => tr("从回复末尾给出的行动里随便挑一个。没有行动可选时，替你写一句。", "Takes one of the actions under the reply at random. Without any, it writes a line for you."),
  },
  {
    id: "continue",
    name: () => tr("不替我说话，只往下讲", "Tell on without speaking for me"),
    about: () => tr("你的角色不说话也不做决定，由场景和其他人推动故事。", "Your character says and decides nothing. The scene and the others carry the story."),
  },
];

/** Whole seconds until a moment. */
function useSeconds(until?: number): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!until) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const left = Math.max(0, until - Date.now());
      setSeconds(Math.ceil(left / 1000));
      if (left > 0) timer = setTimeout(tick, left % 1000 || 1000);
    };
    tick();
    return () => clearTimeout(timer);
  }, [until]);
  return seconds;
}

/** What the next round will be: asking for an answer that is still missing comes first. */
const selectNextMove = derive([selectLastMessage, selectSettings], (last, { autopilot }): AutopilotMove | "answer" => {
  if (last?.role === "user") return "answer";
  if (autopilot.move !== "choose") return autopilot.move;
  return transformMessageForDisplay(activeText(last), []).actionChoices.length ? "choose" : "write";
});

function comingUp(seconds: number, move: AutopilotMove | "answer"): string {
  if (move === "answer") {
    return tr(`${seconds} 秒后请对方回答`, `Asks for the answer in ${seconds} s`);
  }
  if (move === "continue") return tr(`${seconds} 秒后接着往下讲`, `Tells on in ${seconds} s`);
  if (move === "choose") return tr(`${seconds} 秒后替你选一个行动`, `Picks an action for you in ${seconds} s`);
  return tr(`${seconds} 秒后替你写一句并发送`, `Writes and sends your line in ${seconds} s`);
}

/** The number apart from the words, so that a look can make an instrument of it. */
function Countdown({ text, seconds }: { text: string; seconds: number }) {
  const [before, ...after] = text.split(String(seconds));
  return <>{before}<span className="autopilot-number">{seconds}</span>{after.join(String(seconds))}</>;
}

function whyPaused({ pausedFor, roundsDone }: AutopilotState, limit: string, typed: boolean): string {
  switch (pausedFor) {
    case "rounds": return tr(`已经自动写了 ${roundsDone} 轮，先停在这里`, `Wrote ${roundsDone} rounds and stopped here`);
    case "cost": return tr(`这一程花到了上限 ${limit}，先停下`, `Stopped at the spending limit of ${limit}`);
    case "typing":
      return typed
        ? tr("你在写自己的话，先等你。发出去后接着写", "Waiting while you write. It goes on after you send")
        : tr("刚才在等你写，要接着自动写吗", "It waited for you. Go on writing by itself?");
    case "background": return tr("你离开了一会儿，先停下", "Stopped while you were away");
    case "empty": return tr("没有可以接着写的内容，先停下", "Nothing to go on from");
    case "error": return tr("出了点问题，先停下", "Something went wrong, so it stopped");
    default: return tr("你按了停止，先停在这里", "You stopped it");
  }
}

/**
 * Tells what the autopilot does next and when, with the ways to hurry it, stop it or change it.
 * `away`: the reader is further up, and it waits for them.
 */
export function AutopilotBar({ away }: { away: boolean }) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const auto = useStore((s) => s.autopilot);
  const writing = useStore((s) => s.stream !== null);
  const drafting = useStore(selectDrafting);
  const typed = useStore((s) => Boolean(s.composer.trim()));
  const next = useStore(selectNextMove);
  const { maxRounds, maxCostUsd, delaySeconds } = useStore(selectSettings).autopilot;
  const money = useStore(selectMoney);
  const showsCosts = useFeature("chat.costs");
  const counting = auto.phase === "countdown" && !writing;
  const seconds = useSeconds(counting ? auto.nextAt : undefined);
  if (!auto.on) return null;

  const paused = auto.phase === "paused" && !writing;
  const round = Math.min(maxRounds, auto.roundsDone + (counting ? 1 : 0));
  const text = paused ? whyPaused(auto, money(maxCostUsd), typed)
    : drafting ? t("正在替你写这一句", "Writing your line")
      : writing || auto.phase === "acting" ? (auto.roundsDone ? t("正在写对方的回应", "Writing the reply") : t("写完这段就开始", "Starts after this reply"))
        : !auto.nextAt && away ? (
          <button type="button" className="link" onClick={room.toEnd}>
            {t("你在看前面的内容，回到最新就继续", "You are reading further up. Back to the end to go on")}
          </button>
        ) : !auto.nextAt ? t("先等你忙完，再接着写", "Waiting until you are done")
          : <Countdown text={comingUp(seconds, next)} seconds={seconds} />;
  const facts = [
    !paused && round > 0 && t(`第 ${round} 轮，共 ${maxRounds} 轮`, `Round ${round} of ${maxRounds}`),
    showsCosts && auto.spentUsd > 0 && t(`已花 ${money(auto.spentUsd, true)}`, `${money(auto.spentUsd, true)} so far`),
  ].filter(Boolean).join(t("，", ", "));

  return (
    <section className="autopilot" data-flow="fade" data-phase={paused ? "paused" : counting ? "countdown" : "acting"} aria-label={t("自动续写", "Autoplay")}>
      {counting && auto.nextAt && (
        <span className="autopilot-time" key={auto.nextAt} aria-hidden style={{ "--wait": `${delaySeconds}s` } as React.CSSProperties} />
      )}
      <div className="autopilot-text">
        <p role="status">{text}</p>
        <p className="autopilot-facts">
          {facts && <span className="figure">{facts}</span>}
          <button type="button" className="link" onClick={() => room.open({ name: "autopilot" })}>{t("换做法", "Change")}</button>
        </p>
      </div>
      {counting && auto.nextAt && <Button size="small" icon={<FastForward />} onClick={autopilotNow}>{t("现在就写", "Now")}</Button>}
      {paused && !(auto.pausedFor === "typing" && typed) && (
        <Button size="small" icon={<Play />} onClick={() => {
          if (auto.pausedFor === "error") setState({ generationError: null });
          room.toEnd();
          resumeAutopilot();
        }}>
          {auto.pausedFor === "rounds" ? t(`再写 ${maxRounds} 轮`, `${maxRounds} more`) : t("接着写", "Go on")}
        </Button>
      )}
      {writing && (
        <IconButton size="small" className="autopilot-stop" label={t("停止", "Stop")} onClick={stopFromPlayer}><Square /></IconButton>
      )}
      <IconButton size="small" label={t("关掉自动续写", "Turn autoplay off")} onClick={() => setAutopilot(false)}><X /></IconButton>
    </section>
  );
}

/** The one switch. The first time it explains itself before anything is written. */
export function AutopilotSwitch() {
  const { t } = useUiLanguage();
  const room = useRoom();
  const on = useStore((s) => s.autopilot.on);
  const known = useStore((s) => s.settings?.autopilot !== undefined);
  const missing = useStore(selectMissing);
  return (
    <label className="composer-auto">
      <span>{t("自动续写", "Autoplay")}</span>
      <input
        type="checkbox" role="switch" className="switch" checked={on} disabled={Boolean(missing) && !on}
        onChange={() => {
          if (on) return setAutopilot(false);
          if (!known) return room.open({ name: "autopilot" });
          room.toEnd();
          setAutopilot(true);
        }}
      />
    </label>
  );
}
