import { useState } from "react";
import { selectPromptPreset, selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { MemoryChapterEntry, SessionMemoryState } from "../../../types/models";
import { Button, confirmDelete, cx, Section, useUiLanguage } from "../../../ui";
import { SavedField } from "../parts/SavedField";
import { changeMemory } from "../parts/save";
import { spanText } from "./words";

/** Chapters that are shown before the player asks for the ones before them. */
const SHOWN = 3;

const latestFirst = (memory: SessionMemoryState) =>
  [...(memory.shortTermSteps ?? [])].sort((a, b) => b.seq - a.seq);

/** To read: the chapters as one text, and what happened last. */
export function Story({ memory }: { memory: SessionMemoryState }) {
  const { t } = useUiLanguage();
  const [all, setAll] = useState(false);
  const chapters = [...memory.chapters].sort((a, b) => a.fromSeq - b.fromSeq);
  const hidden = all ? 0 : Math.max(0, chapters.length - SHOWN);
  const steps = latestFirst(memory).slice(0, 5).reverse();
  if (!chapters.length && !steps.length) return null;
  return (
    <Section title={t("到现在为止", "The story so far")}>
      {hidden > 0 && (
        <Button size="small" className="mem-earlier" onClick={() => setAll(true)}>
          {t(`从头看，前面还有 ${hidden} 章`, `From the beginning: ${hidden} more`)}
        </Button>
      )}
      <ol className="mem-line">
        {chapters.slice(hidden).map((chapter) => (
          <li key={chapter.id} className="mem-point">
            <h4 className="mem-title">{chapter.title}</h4>
            <p className="mem-prose">{chapter.summary}</p>
            {chapter.relationshipDelta && <p className="mem-bond">{chapter.relationshipDelta}</p>}
          </li>
        ))}
        {steps.length > 0 && (
          <li className="mem-point is-now">
            <h4 className="mem-title">{t("刚才", "Just now")}</h4>
            {steps.map((step) => <p key={step.seq} className="mem-prose">{step.summary}</p>)}
          </li>
        )}
      </ol>
    </Section>
  );
}

/** To work on: chapters that open one at a time. */
export function ChapterList({ sessionId, memory }: { sessionId: string; memory: SessionMemoryState }) {
  const { t } = useUiLanguage();
  const chapters = [...memory.chapters].sort((a, b) => a.fromSeq - b.fromSeq);
  const [open, setOpen] = useState<string | null>(null);

  const change = (id: string, patch: Partial<MemoryChapterEntry>) =>
    changeMemory(sessionId, (now) => ({
      chapters: now.chapters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));

  const remove = async (chapter: MemoryChapterEntry) => {
    const isLast = chapter.toSeq >= memory.archivedUpToSeq;
    const sure = await confirmDelete(
      t(`删除「${chapter.title}」？`, `Delete “${chapter.title}”?`),
      isLast
        ? t("聊天记录还在，这一段会重新按原文发送。", "The chat stays. This part will be sent word for word again.")
        : t("聊天记录还在，但它后面已有别的章节，所以模型不会再知道这一段。", "The chat stays, but later chapters exist, so the model will no longer know about this part.")
    );
    if (!sure) return;
    void changeMemory(sessionId, (now) => {
      const rest = now.chapters.filter((c) => c.id !== chapter.id);
      return { chapters: rest, archivedUpToSeq: Math.max(-1, ...rest.map((c) => c.toSeq)) };
    });
  };

  const removeAll = async () => {
    const sure = await confirmDelete(
      t(`删除全部 ${chapters.length} 章？`, `Delete all ${chapters.length} chapters?`),
      t("聊天记录和细节都还在，整段聊天会重新按原文发送。", "The chat and the details stay. The whole chat will be sent word for word again.")
    );
    if (sure) void changeMemory(sessionId, () => ({ chapters: [], archivedUpToSeq: -1 }));
  };

  if (!chapters.length && !memory.shortTermSteps?.length) return null;
  return (
    <Section
      title={t("经过", "What happened")}
      action={chapters.length > 1 && (
        <Button size="small" kind="plain" onClick={() => void removeAll()}>{t("全部删除", "Delete all")}</Button>
      )}
    >
      <ol className="mem-line">
        {chapters.map((chapter) => {
          const isOpen = chapter.id === open;
          return (
            <li key={chapter.id} className={cx("mem-point", isOpen && "is-open")}>
              <button
                type="button"
                className="mem-head"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : chapter.id)}
              >
                <span className="mem-title">{chapter.title || t("没有标题", "Untitled")}</span>
                <span className="row-meta">{spanText(chapter.fromSeq, chapter.toSeq)}</span>
                {!isOpen && <span className="mem-short">{chapter.summary}</span>}
              </button>
              {isOpen && (
                <div className="bench-form">
                  <SavedField label={t("标题", "Title")} value={chapter.title} save={(title) => change(chapter.id, { title })} />
                  <SavedField label={t("经过", "What happened")} rows={5} maxRows={16} value={chapter.summary}
                    save={(summary) => change(chapter.id, { summary })} />
                  <SavedField label={t("关系的变化", "How the bond changed")} value={chapter.relationshipDelta ?? ""}
                    placeholder={t("没有变化可以空着", "Leave empty if nothing changed")}
                    save={(relationshipDelta) => change(chapter.id, { relationshipDelta: relationshipDelta || undefined })} />
                  <Button size="small" kind="plain" className="bench-delete" onClick={() => void remove(chapter)}>
                    {t("删除这一章", "Delete this chapter")}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
        <Steps memory={memory} />
      </ol>
    </Section>
  );
}

/** The short notes that come with every reply. */
function Steps({ memory }: { memory: SessionMemoryState }) {
  const { t } = useUiLanguage();
  const [all, setAll] = useState(false);
  const { hiddenBlockMode } = useStore(selectSettings);
  const passthrough = useStore((s) => Boolean(selectPromptPreset(s)?.rawPassthrough));
  const steps = latestFirst(memory);
  const why =
    hiddenBlockMode === "raw"
      ? t("隐藏块协议设成了「原样」，回复里不带短记，这里不会再增加。", "The hidden block protocol is set to raw: replies bring no notes, so none are added here.")
      : passthrough
        ? t("提示词预设是原样发送的，除非角色卡自己带短记，这里不会增加。", "The prompt preset is sent as it is: unless the card itself brings notes, none are added here.")
        : t("每条回复自动记一笔。归档时给模型参考，平时不发送。", "Noted with every reply. The model sees these when it writes a chapter, not in the chat.");
  if (!steps.length) return null;
  return (
    <li className="mem-point is-now">
      <h4 className="mem-title">{t("最近几步", "The last steps")}</h4>
      {(all ? steps : steps.slice(0, 5)).map((step) => (
        <p key={step.seq} className="mem-step">
          <span className="row-meta">{step.seq + 1}</span>
          <span>{step.summary}</span>
        </p>
      ))}
      {steps.length > 5 && (
        <Button size="small" kind="plain" className="bench-more" onClick={() => setAll(!all)}>
          {all ? t("收起", "Show fewer") : t(`再看 ${steps.length - 5} 条`, `${steps.length - 5} more`)}
        </Button>
      )}
      <p className="field-help">{why}</p>
    </li>
  );
}
