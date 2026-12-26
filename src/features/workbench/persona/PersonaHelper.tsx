import { useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { makeId } from "../../../db/database";
import { extractPersonaFromGeneratedText, type PersonaChatTurn } from "../../../engine/persona-generator";
import { savePersona, selectPersonaId } from "../../../state/data";
import { selectPersona } from "../../../state/selectors";
import { getState, notify, useStore } from "../../../state/store";
import {
  Button,
  Disclosure,
  IconButton,
  Note,
  Sheet,
  TextArea,
  useUiLanguage,
} from "../../../ui";
import { count, usageText } from "../parts/model";
import { HelperOptions } from "./HelperOptions";
import type { Live, PersonaDraft } from "./usePersonaDraft";

/** The model writes who the player is, in a short talk. */
export function PersonaHelper({ open, onClose, draft }: { open: boolean; onClose: () => void; draft: PersonaDraft }) {
  const { t } = useUiLanguage();
  const current = useStore(selectPersona);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const { turns, answers, live, failure } = draft;
  const begun = turns.length > 0;
  useEffect(() => {
    if (begun) end.current?.scrollIntoView({ block: "end" });
  }, [turns.length, live?.text.length, begun]);

  const send = async (what: string) => {
    setText("");
    if (!(await draft.say(what))) setText(what);
  };

  const use = async (content: string, into: "current" | "new") => {
    const found = extractPersonaFromGeneratedText(content);
    const target = into === "current" ? selectPersona(getState()) : null;
    const persona = {
      ...(target ?? { id: makeId("persona") }),
      name: found.name || target?.name || t("新身份", "New persona"),
      species: found.species || target?.species || "",
      description: found.description,
      updatedAt: Date.now(),
    };
    await savePersona(persona);
    await selectPersonaId(persona.id);
    notify(target
      ? t(`已改写身份「${persona.name}」。`, `Rewrote the persona “${persona.name}”.`)
      : t(`已换成新身份「${persona.name}」。`, `Now playing as “${persona.name}”.`));
    onClose();
  };

  const examples = [
    t("银灰色的狼兽人，沉稳的药师，外冷内热", "A silver-grey wolf, a calm healer, cold outside and warm within"),
    t("黑龙，江湖游侠，其余你决定", "A black dragon, a wandering swordsman, the rest is up to you"),
    t("随便写一个有反差的", "Surprise me with someone full of contrasts"),
  ];
  const last = turns.length - 1;

  const choices = (turn: PersonaChatTurn) => {
    const isWhole = extractPersonaFromGeneratedText(turn.content).looksCompleteProfile;
    return (
      <div className="persona-choices">
        {isWhole ? (
          <Button kind="primary" onClick={() => void use(turn.content, "new")}>{t("用作新身份", "Use as a new persona")}</Button>
        ) : (
          <Button kind="primary" onClick={() => void send(t("其余没定的都由你决定，请直接写出完整的人物档案。", "Decide the rest yourself and write the whole profile now."))}>
            {t("都由你定，直接写", "You decide, just write it")}
          </Button>
        )}
        {current && (
          <Button onClick={() => void use(turn.content, "current")}>
            {t(`覆盖「${current.name}」`, `Overwrite ${current.name}`)}
          </Button>
        )}
        {!isWhole && <Button onClick={() => void use(turn.content, "new")}>{t("就用这段", "Use it as it is")}</Button>}
        <Button onClick={() => void send(t("请从刚才停下的地方接着补完剩下的字段，不要重复前文。", "Go on from where you stopped and fill in the remaining fields. Repeat nothing."))}>
          {t("接着写完", "Write the rest")}
        </Button>
        {answers.length > 1 && (
          <Button onClick={() => void use(answers.map((a) => a.content).join("\n\n"), current ? "current" : "new")}>
            {t("把几段合起来用", "Join the parts and use them")}
          </Button>
        )}
      </div>
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("让 AI 写你的身份", "A persona written by AI")}
      size="normal"
      className="persona-sheet"
      footer={
        <div className="bench-ask">
          <TextArea
            aria-label={t("想当谁", "Who to be")}
            rows={1}
            maxRows={5}
            value={text}
            onChange={setText}
            placeholder={begun ? t("回答它，或说说要改哪里", "Answer, or say what to change") : t("你想当谁？", "Who do you want to be?")}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (text.trim() && !live) void send(text);
            }}
          />
          {live
            ? <IconButton label={t("停下", "Stop")} onClick={draft.stop}><Square /></IconButton>
            : (
              <IconButton className="persona-send" label={t("发送", "Send")} disabled={!text.trim()} onClick={() => void send(text)}>
                <ArrowUp />
              </IconButton>
            )}
        </div>
      }
    >
      {!begun && (
        <>
          <p className="sheet-text">
            {t("说几句就够。它不清楚的会问你，最多三个问题。", "A few words are enough. What it needs to know it asks, three questions at most.")}
          </p>
          <div className="bench-wishes">
            {examples.map((one) => (
              <button key={one} type="button" className="bench-wish" onClick={() => setText(one)}>{one}</button>
            ))}
          </div>
          <HelperOptions draft={draft} />
        </>
      )}
      {begun && (
        <div className="persona-talk">
          {turns.map((turn, i) => turn.role === "user" ? (
            <p key={i} className="persona-said">{turn.content}</p>
          ) : (
            <div key={i} className="persona-answer">
              <Profile text={turn.content} />
              {i === last && !live
                ? choices(turn)
                : (
                  <Button size="small" kind="plain" className="bench-more" onClick={() => void use(turn.content, "new")}>
                    {t("用这一版", "Use this version")}
                  </Button>
                )}
            </div>
          ))}
          {live && <Writing live={live} />}
          {failure && (
            <Note tone="danger" action={turns[last]?.role === "user" && !live && (
              <Button size="small" onClick={() => void draft.retry()}>{t("重试", "Try again")}</Button>
            )}>{failure}</Note>
          )}
          {!live && draft.usage && <p className="field-help">{usageText(draft.usage)}</p>}
          {!live && (
            <Disclosure title={t("选项", "Options")}>
              <HelperOptions draft={draft} />
              <Button size="small" kind="plain" className="bench-delete" onClick={draft.clear}>
                {t("清空，重新开始", "Clear and start again")}
              </Button>
            </Disclosure>
          )}
          <div ref={end} />
        </div>
      )}
      {!begun && failure && <Note tone="danger">{failure}</Note>}
    </Sheet>
  );
}

function Writing({ live }: { live: Live }) {
  const { t } = useUiLanguage();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - live.startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [live.startedAt]);
  return (
    <div className="persona-answer">
      {live.text && <Profile text={live.text} />}
      <p className="bench-busy" role="status">
        <span className="spinner" aria-hidden />
        {live.text
          ? t(`正在写，${count(live.text.length)} 字`, `Writing, ${count(live.text.length)} characters`)
          : live.thinking
            ? t(`正在想，${seconds} 秒`, `Thinking, ${seconds} s`)
            : t(`等模型回答，${seconds} 秒`, `Waiting for the model, ${seconds} s`)}
      </p>
      {live.thinking && (
        <Disclosure title={t("它在想什么", "What it thinks")}>
          <p className="persona-thinking">{live.thinking}</p>
        </Disclosure>
      )}
    </div>
  );
}

/** The model answers in simple Markdown: "- **Name**: …". */
function Profile({ text }: { text: string }) {
  return (
    <div className="persona-profile">
      {text.split(/\n+/).filter((line) => line.trim()).map((line, i) => (
        <p key={i}>
          {line.replace(/^\s*(?:[-*•]\s+|#+\s*)/, "").split(/\*\*(.+?)\*\*/).map((part, at) =>
            at % 2 ? <strong key={at}>{part}</strong> : part
          )}
        </p>
      ))}
    </div>
  );
}
