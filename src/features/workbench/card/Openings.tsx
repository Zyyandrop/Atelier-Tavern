import { useEffect, useMemo, useRef, useState } from "react";
import { Languages, MessageSquarePlus, Square } from "lucide-react";
import { isSealedCard } from "../../../engine/card-crypto";
import { translateTextToLiteraryChineseWithUsage } from "../../../engine/llm-client";
import { addGreeting } from "../../../state/messages";
import { substituteFor } from "../../../state/runtime";
import { selectSession, selectSettings } from "../../../state/selectors";
import { errorText, getState, useStore } from "../../../state/store";
import type { CharacterCard } from "../../../types/models";
import { Button, cx, Note, Section, useUiLanguage } from "../../../ui";
import { noKeyText, readyApiPreset, usageText } from "../parts/model";
import { patchCard } from "../parts/save";

/** Whether a text is worth translating into Chinese. */
const isForeign = (text: string) => (text.match(/[\u4e00-\u9fff]/g)?.length ?? 0) < text.length * 0.15;

/** The first messages of a card: to read, and to try in the open chat. */
export function Openings({ card, isLead }: { card: CharacterCard; isLead: boolean }) {
  const { t } = useUiLanguage();
  const messages = useStore((s) => s.messages);
  const session = useStore(selectSession);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ tone: "good" | "danger" | "warn"; text: string } | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const sealed = isSealedCard(card);
  const all = useMemo(() => {
    if (sealed) {
      return card.protection?.keepFirstMesPublic ? [{ id: "first", title: t("开场白", "Opening"), text: card.firstMes }] : [];
    }
    return [
      { id: "first", title: t("开场白", "Opening"), text: card.firstMes },
      ...card.alternateGreetings.map((text, i) => ({ id: `alt-${i}`, title: t(`备选 ${i + 1}`, `Alternative ${i + 1}`), text })),
      ...(card.storylines ?? []).map((line) => ({ id: line.id, title: line.title, text: line.firstMes })),
    ];
  }, [card, sealed, t]);
  const openings = all.filter((one) => one.text?.trim());

  const first = messages.find((m) => m.seq === 0 && m.role === "assistant");
  const present = useMemo(() => {
    const swipes = new Set(first?.swipes.map((swipe) => swipe.content.trim()));
    const fill = substituteFor(getState(), session, card.name);
    return new Set(openings.filter((one) => swipes.has(fill(one.text).trim())).map((one) => one.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, session?.id, all]);
  if (!openings.length) return null;

  const translate = async (id: string, text: string) => {
    const preset = readyApiPreset();
    if (!preset) return setOutcome({ tone: "warn", text: noKeyText() });
    const mine = new AbortController();
    request.current = mine;
    setBusy(id);
    setOutcome(null);
    try {
      const { content, usage } = await translateTextToLiteraryChineseWithUsage(
        preset, text, "greeting", mine.signal, selectSettings(getState()).modelPriceTable
      );
      if (!content.trim()) throw new Error(t("模型没有写出内容", "The model wrote nothing"));
      if (!sealed) await patchCard(card.id, (now) => ({ alternateGreetings: [...now.alternateGreetings, content] }));
      if (isLead && first) await addGreeting(content);
      setOutcome({
        tone: "good",
        text: [
          sealed ? t("译文加进了对话。", "The translation is in the chat.") : t("译文存成了一条备选开场白。", "Saved the translation as an alternative opening."),
          usageText(usage),
        ].join(" "),
      });
    } catch (err) {
      if (!mine.signal.aborted) setOutcome({ tone: "danger", text: t(`没有译成：${errorText(err)}`, `Not translated: ${errorText(err)}`) });
    } finally {
      request.current = null;
      setBusy(null);
    }
  };

  const about = !isLead
    ? t("群聊用的是主卡的开场白，这里只能看。", "The group began with the opening of its first card. These are to read.")
    : first
      ? t("加进对话后，在第一条消息上左右翻页切换。", "Add one, then swipe on the first message to switch.")
      : t("这段对话没有开场白，加不进来。新开一段就能用。", "This chat did not begin with an opening, so none can be added. Start a new chat to use one.");

  return (
    <Section title={t("开场白", "Openings")} about={about}>
      <ul className="list">
        {openings.map(({ id, title, text }) => {
          const isOpen = open === id;
          return (
            <li key={id} className={cx("bench-item", isOpen && "is-open")}>
              <button type="button" className="bench-item-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : id)}>
                <span className="row-line">
                  <span className="row-title">{title}</span>
                  {present.has(id) && <span className="row-meta">{t("已在对话里", "In the chat")}</span>}
                </span>
                {!isOpen && <span className="bench-item-short">{text}</span>}
              </button>
              {isOpen && (
                <div className="bench-item-body">
                  <p className="bench-prose">{text}</p>
                  <div className="bench-row-actions">
                    {isLead && first && !present.has(id) && (
                      <Button size="small" icon={<MessageSquarePlus />} onClick={() => void addGreeting(text)}>
                        {t("加进对话", "Add to the chat")}
                      </Button>
                    )}
                    {busy === id ? (
                      <Button size="small" icon={<Square />} onClick={() => request.current?.abort()}>{t("停下", "Stop")}</Button>
                    ) : isForeign(text) && (
                      <Button size="small" icon={<Languages />} disabled={Boolean(busy)} onClick={() => void translate(id, text)}>
                        {t("译成中文", "Translate to Chinese")}
                      </Button>
                    )}
                  </div>
                  {busy === id && (
                    <p className="bench-busy" role="status"><span className="spinner" aria-hidden />{t("正在翻译…", "Translating…")}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {outcome && <Note tone={outcome.tone}>{outcome.text}</Note>}
    </Section>
  );
}
