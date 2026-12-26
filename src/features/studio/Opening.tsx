import { useRef, useState } from "react";
import { Languages, Plus, Trash2 } from "lucide-react";
import { isLikelyEnglishCard } from "../../engine/card-io";
import { translateTextToLiteraryChineseWithUsage } from "../../engine/llm-client";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { openSettings } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { errorText, useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, confirmDelete, Disclosure, Note, Section, useUiLanguage } from "../../ui";
import { editCard } from "./edits";
import { exampleFor } from "./examples";
import { Writing } from "./fields";
import { firstLine, sizeOf } from "./text";

export function FirstText({ card, rows = 10 }: { card: CharacterCard; rows?: number }) {
  const { t } = useUiLanguage();
  return (
    <Writing
      label={t("故事的第一段", "The first paragraph of the story")}
      prose rows={rows}
      value={card.firstMes}
      save={(firstMes) => void editCard(card.id, { firstMes })}
      example={exampleFor(card).firstMes}
      help={t("玩家打开对话就看到它，模型也会照着它的长短和口气往下写。", "The first thing the player sees. The model keeps to its length and its tone.")}
    />
  );
}

export function Opening({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState<number | null>(null);
  const others = card.alternateGreetings;
  const change = (make: (all: string[]) => string[]) =>
    editCard(card.id, (now) => ({ alternateGreetings: make([...now.alternateGreetings]) }));

  const remove = async (at: number) => {
    if (others[at].trim() && !(await confirmDelete(t("删除这个开头？", "Delete this opening?")))) return;
    setOpen(null);
    await change((all) => all.filter((_, i) => i !== at));
  };

  return (
    <>
      <FirstText card={card} />
      <Translate card={card} />
      <Section
        className="studio-others"
        title={t("别的开头", "Other openings")}
        about={t("玩家可以在第一条消息上左右翻着选。", "The player can leaf through them at the first message.")}
        action={
          <Button size="small" icon={<Plus />} onClick={() => {
            setOpen(others.length);
            void change((all) => [...all, ""]);
          }}>
            {t("加一个", "Add")}
          </Button>
        }
      >
        {others.length > 0 && (
          <div className="studio-folds">
            {others.map((text, i) => (
              <Disclosure
                key={i}
                className="studio-fold"
                open={open === i}
                onToggle={(on) => setOpen(on ? i : null)}
                title={<FoldTitle title={t(`第 ${i + 2} 个开头`, `Opening ${i + 2}`)} text={open === i ? "" : firstLine(text)} />}
                meta={sizeOf(text)}
              >
                <Writing
                  label={t("第一段", "First paragraph")} prose rows={6} value={text} autoFocus={!text}
                  save={(next) => void change((all) => all.map((old, at) => (at === i ? next : old)))}
                />
                <div className="studio-fold-foot">
                  <Button kind="plain" size="small" icon={<Trash2 />} className="studio-delete" onClick={() => void remove(i)}>{t("删除", "Delete")}</Button>
                </div>
              </Disclosure>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

/** The line of a fold: what it is, and how it begins. */
export function FoldTitle({ title, text }: { title: string; text?: string }) {
  return (
    <span className="studio-fold-title">
      <span className="row-title">{title}</span>
      {text && <span className="row-sub">{text}</span>}
    </span>
  );
}

/** Offered only for an English text: adds a Chinese one beside it. */
function Translate({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const preset = useStore(selectApiPreset);
  const { modelPriceTable } = useStore(selectSettings);
  const stop = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  if (!isLikelyEnglishCard({ firstMes: card.firstMes })) return null;
  const ready = preset && (!presetNeedsApiKey(preset) || preset.apiKey.trim());

  const run = async () => {
    if (!preset) return;
    const control = new AbortController();
    stop.current = control;
    setBusy(true);
    setFailure("");
    try {
      const { content } = await translateTextToLiteraryChineseWithUsage(preset, card.firstMes, "greeting", control.signal, modelPriceTable);
      if (!content.trim()) throw new Error(t("模型没有写出东西", "The model wrote nothing"));
      await editCard(card.id, (now) => ({ alternateGreetings: [...now.alternateGreetings, content.trim()] }));
    } catch (err) {
      if (!control.signal.aborted) setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Note
      tone={failure ? "danger" : "info"}
      action={ready
        ? <Button size="small" icon={busy ? undefined : <Languages />} onClick={() => (busy ? stop.current?.abort() : void run())}>
            {busy ? t("停下", "Stop") : failure ? t("再试一次", "Try again") : t("译成中文", "Translate")}
          </Button>
        : <Button size="small" onClick={() => void openSettings("api")}>{t("连接模型", "Connect a model")}</Button>}
    >
      {failure
        ? t(`没有译成：${failure}`, `Not translated: ${failure}`)
        : busy
          ? t("正在译成中文，写好后会放进下面的列表。", "Translating. The Chinese text will be added to the list below.")
          : t("这段是英文。可以让模型译成中文，作为另一个开头，原文不动。", "This text is English. The model can add a Chinese one as another opening. The original stays.")}
    </Note>
  );
}
