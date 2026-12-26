import { useEffect, useRef, useState } from "react";
import { ArrowUp, Feather, MessageCircle, RotateCw, SlidersHorizontal, Square, Undo2 } from "lucide-react";
import { useComposerViewport } from "../../hooks/useComposerViewport";
import { useFeature } from "../../modes/features";
import { stopFromPlayer, typeInComposer } from "../../state/autopilot";
import { draftLine, requestReply } from "../../state/generation";
import { openSettings, WIDE } from "../../state/navigation";
import { isToolCallingOn, isWebSearchOn, selectApiPreset, selectSession, selectSettings } from "../../state/selectors";
import { derive, getState, setState, useStore } from "../../state/store";
import type { TokenUsage } from "../../types/models";
import { Avatar, Button, cx, IconButton, Note, TextArea, useMedia, useUiLanguage } from "../../ui";
import { AutopilotBar, AutopilotSwitch } from "./Autopilot";
import { selectDrafting, selectMissing, selectSpeakers, selectWriting, speakerLabel, useRoom } from "./room";

/** Something that changes how replies are written is on for this chat. */
const selectSteered = derive([selectSession, selectApiPreset, selectSettings], (session, preset, set) =>
  Boolean(session?.storyDirection) || isWebSearchOn(session, preset) || isToolCallingOn(session, preset, set)
);

/** A line the AI drafted: the notes it was made from can be brought back. */
interface Drafted {
  outline: string;
  usage?: TokenUsage;
}

function useDrafted() {
  const [drafted, setDrafted] = useState<Drafted | null>(null);
  const empty = useStore((s) => !s.composer.trim());
  const writing = useStore(selectWriting);
  const write = async () => {
    // Once more: from the player's own notes, not from the first draft.
    const outline = drafted && getState().composer ? drafted.outline : getState().composer;
    setState({ composer: outline });
    setDrafted({ outline });
    const draft = await draftLine();
    setDrafted(getState().composer.trim() !== outline.trim() ? { outline, usage: draft?.usage } : null);
  };
  const undo = () => {
    setState({ composer: drafted?.outline ?? "" });
    setDrafted(null);
  };
  // Sent, or emptied by hand
  useEffect(() => {
    if (empty && !writing) setDrafted(null);
  }, [empty, writing]);
  return { drafted, write, undo };
}

/** Who answers next in a group. Nobody chosen: one after the other. */
function Speakers({ chosen, onChoose }: { chosen?: string; onChoose: (id?: string) => void }) {
  const { t } = useUiLanguage();
  const speakers = useStore(selectSpeakers);
  if (!speakers || speakers.all.length < 2) return null;
  return (
    <div className="speakers" role="radiogroup" aria-label={t("接下来谁说话", "Who speaks next")}>
      <button type="button" role="radio" aria-checked={!chosen} className="speaker speaker-turns" onClick={() => onChoose()}>
        {t("轮流", "In turn")}
      </button>
      {speakers.all.map((card) => (
        <button
          key={card.id} type="button" role="radio" aria-checked={chosen === card.id}
          className={cx("speaker", !chosen && speakers.next.id === card.id && "is-next")}
          onClick={() => onChoose(chosen === card.id ? undefined : card.id)}
        >
          <Avatar card={card} size={24} />
          <span>{speakerLabel(card, speakers.all)}</span>
        </button>
      ))}
    </div>
  );
}

function MissingConnection({ what }: { what: "connection" | "key" | "model" }) {
  const { t } = useUiLanguage();
  return (
    <Note action={<Button size="small" kind="primary" onClick={() => void openSettings("api")}>{t("去设置", "Set it up")}</Button>}>
      {what === "model"
        ? t("还没有选模型，对方暂时不能回答。", "No model is chosen yet, so nobody can answer.")
        : t("还没有接上 AI，对方暂时不能回答。填好接口的 Key 就能开始。", "No AI is connected yet. Add an API key and the story can begin.")}
    </Note>
  );
}

/** While the autopilot runs, a phone shows the field as one line. It opens for whoever wants to write. */
function useFolded() {
  const runs = useStore((s) => s.autopilot.on && s.autopilot.phase !== "paused");
  const [opened, setOpened] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!runs) setOpened(false);
    return () => clearTimeout(timer.current);
  }, [runs]);
  return {
    folded: runs && !opened,
    onFocus: () => {
      clearTimeout(timer.current);
      setOpened(true);
    },
    // Not at once: the finger may be on its way to one of the buttons.
    onBlur: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOpened(false), 400);
    },
  };
}

export function Composer({ speakerId, onSpeaker, away }: {
  speakerId?: string;
  onSpeaker: (id?: string) => void;
  /** The reader is further up */
  away: boolean;
}) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const text = useStore((s) => s.composer);
  const writing = useStore(selectWriting);
  const drafting = useStore(selectDrafting);
  const missing = useStore(selectMissing);
  const speakers = useStore(selectSpeakers);
  const steered = useStore(selectSteered);
  const steers = useFeature("chat.direction");
  const wide = useMedia(`${WIDE}, (hover: hover) and (pointer: fine)`);
  const field = useComposerViewport();
  const { drafted, write, undo } = useDrafted();
  const { folded, onFocus, onBlur } = useFolded();
  const composed = useRef(0);
  const full = Boolean(text.trim());
  const speaker = speakers && ((speakerId && speakers.all.find((c) => c.id === speakerId)) || speakers.next);
  const callName = speaker && speakerLabel(speaker, speakers.all);
  const calls = !full && !writing && !missing && speaker;

  const send = () => {
    if (writing || missing) return;
    if (full) room.send(text.trim(), drafted?.usage);
    else if (speaker) void requestReply({ speakerId: speaker.id });
    // On a phone the keyboard makes room for the answer.
    if (!wide) field.current?.blur();
  };

  // The end of a draft is what is being written.
  useEffect(() => {
    if (drafting && field.current) field.current.scrollTop = field.current.scrollHeight;
  }, [text, drafting, field]);
  const wasDrafting = useRef(false);
  useEffect(() => {
    if (wasDrafting.current && !drafting && wide && getState().composer) {
      const { length } = getState().composer;
      field.current?.focus({ preventScroll: true });
      field.current?.setSelectionRange(length, length);
    }
    wasDrafting.current = drafting;
  }, [drafting, wide, field]);

  return (
    <footer className={cx("composer", folded && "is-folded")}>
      <div className="composer-inner">
        {missing && <MissingConnection what={missing} />}
        <Speakers chosen={speakerId} onChoose={onSpeaker} />
        <AutopilotBar away={away} />
        <div className={cx("composer-box", drafting && "is-drafting")} onFocus={onFocus} onBlur={onBlur}>
          <TextArea
            ref={field}
            className="composer-text"
            rows={1}
            maxRows={8}
            enterKeyHint={wide ? "send" : "enter"}
            aria-label={t("你的下一步", "Your next move")}
            placeholder={drafting ? t("正在替你写…", "Writing for you…") : t("写下你的下一步…", "What do you do next?")}
            value={text}
            onChange={typeInComposer}
            onCompositionEnd={() => (composed.current = performance.now())}
            onKeyDown={(e) => {
              // The Enter that ends a composition is not one to send with. Safari reports it afterwards.
              const composing = e.nativeEvent.isComposing || e.keyCode === 229 || performance.now() - composed.current < 60;
              if (e.key !== "Enter" || e.shiftKey || composing) return;
              if (!wide && !e.ctrlKey && !e.metaKey) return;
              e.preventDefault();
              if (full) send();
            }}
          />
          <div className="composer-row">
            <button
              type="button" className="tool composer-draft" disabled={writing || Boolean(missing)}
              title={full && !drafted ? t("把你写的要点写成一句完整的话", "Turn your notes into a full line") : t("让 AI 替你写下一句，改过再发", "Let the AI write your next line. You can change it")}
              onClick={() => void write()}
            >
              {drafted && !drafting ? <RotateCw /> : <Feather />}
              <span>{drafting ? t("正在写", "Writing") : drafted ? t("换一句", "Another") : t("代写", "Draft")}</span>
            </button>
            {drafted && !drafting && (
              <button type="button" className="tool composer-undo" onClick={undo}
                title={drafted.outline.trim() ? t("找回你写的要点", "Bring your notes back") : t("清空代写的内容", "Clear the draft")}>
                <Undo2 /><span>{t("撤回", "Undo")}</span>
              </button>
            )}
            {steers && !drafted && (
              <IconButton
                size="small" className={cx("composer-steer", steered && "is-on")}
                label={steered ? t("剧情与回复，有设定在生效", "Story and replies, something is set") : t("剧情与回复", "Story and replies")}
                onClick={() => room.open({ name: "reply" })}
              >
                <SlidersHorizontal />
              </IconButton>
            )}
            <span className="composer-gap" />
            <AutopilotSwitch />
            {writing ? (
              <button type="button" className="composer-send is-stop" aria-label={t("停止", "Stop")} title={t("停止", "Stop")} onClick={stopFromPlayer}>
                <Square />
              </button>
            ) : (
              <button
                type="button" className={cx("composer-send", calls && "is-call")} disabled={Boolean(missing) || (!full && !speaker)}
                aria-label={calls ? t(`请${callName}说话`, `Let ${callName} speak`) : t("发送", "Send")}
                title={calls ? t(`请${callName}说话`, `Let ${callName} speak`) : t("发送", "Send")}
                onClick={send}
              >
                {calls ? <MessageCircle /> : <ArrowUp />}
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
