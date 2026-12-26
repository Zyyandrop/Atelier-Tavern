import { useMemo, useState } from "react";
import { Archive as ArchiveIcon, Zap } from "lucide-react";
import { getArchiveCandidateMessages } from "../../../engine/memory-engine";
import { archiveNow } from "../../../state/after-reply";
import { selectSettings } from "../../../state/selectors";
import { errorText, useStore } from "../../../state/store";
import type { ChatSession, SessionMemoryState } from "../../../types/models";
import { Button, Note, useUiLanguage } from "../../../ui";
import { count, noKeyText, readyApiPreset, usageText } from "../parts/model";
import { spanText } from "./words";

type Outcome = { tone: "good" | "danger" | "warn"; text: string };

/** How much of the chat is in chapters, and the button that makes the next one. */
export function Archive({ session, memory, quiet }: {
  session: ChatSession;
  memory: SessionMemoryState;
  /** Nothing is remembered yet: it speaks only when there is something to archive */
  quiet: boolean;
}) {
  const { t } = useUiLanguage();
  const messages = useStore((s) => s.messages);
  const { memoryAutoArchiveSteps: steps } = useStore(selectSettings);
  const [written, setWritten] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const waiting = useMemo(() => getArchiveCandidateMessages(messages, memory).length, [messages, memory]);
  const batch = Math.min(waiting, memory.batchSize);
  const auto = memory.autoArchive ? memory.batchSize : steps;

  const run = async (offline: boolean) => {
    const preset = offline ? null : readyApiPreset();
    if (!offline && !preset) return setOutcome({ tone: "warn", text: noKeyText() });
    setOutcome(null);
    setWritten(0);
    try {
      const done = await archiveNow(session.id, preset, setWritten);
      if (!done) {
        return setOutcome({ tone: "warn", text: t("这段对话正在自动归档，等一下再看。", "This chat is being archived already. Look again in a moment.") });
      }
      const { chapter, newAnchors, usage, usedOfflineFallback } = done;
      const fellBack = usedOfflineFallback && !offline;
      setOutcome({
        tone: fellBack ? "warn" : "good",
        text: [
          t(`${spanText(chapter.fromSeq, chapter.toSeq)}已收成一章，记下 ${newAnchors.length} 条细节。`,
            `${spanText(chapter.fromSeq, chapter.toSeq)} are now a chapter, with ${newAnchors.length} details.`),
          fellBack && t("模型的回答读不懂，这一章是摘录。", "The model's answer could not be read, so this chapter is made of excerpts."),
          usageText(usage),
        ].filter(Boolean).join(" "),
      });
    } catch (err) {
      setOutcome({ tone: "danger", text: t(`没有归档成：${errorText(err)}`, `Not archived: ${errorText(err)}`) });
    } finally {
      setWritten(null);
    }
  };

  const busy = written !== null;
  if (quiet && !waiting && !busy && !outcome) return null;
  return (
    <div className="mem-state" data-count={waiting || memory.archivedUpToSeq + 1 || memory.keepRecentCount}>
      <p className="mem-state-text">
        {memory.archivedUpToSeq >= 0
          ? t(`前 ${memory.archivedUpToSeq + 1} 条已收进章节，`, `Up to message ${memory.archivedUpToSeq + 1} it is in chapters, `)
          : t("还没有收进章节的消息，", "No messages are in chapters yet; ")}
        {waiting
          ? t(`${waiting} 条在等。`, `${waiting} are waiting. `)
          : t(`最近 ${memory.keepRecentCount} 条按原文发送。`, `the last ${memory.keepRecentCount} are sent word for word. `)}
        {waiting > 0 && memory.enabled && (auto
          ? t(`满 ${auto} 条自动归档。`, `At ${auto} it happens by itself.`)
          : t("自动归档关着。", "Automatic archiving is off."))}
      </p>
      {(waiting > 0 || busy) && (
        <div className="mem-state-actions">
          <Button icon={<ArchiveIcon />} busy={busy} onClick={() => void run(false)}>
            {busy
              ? written ? t(`正在写，${count(written)} 字`, `Writing, ${count(written)}`) : t("正在读…", "Reading…")
              : t(`归档 ${batch} 条`, `Archive ${batch}`)}
          </Button>
          {!busy && (
            <Button kind="plain" icon={<Zap />} onClick={() => void run(true)}>
              {t("只摘录，不花钱", "Excerpts only, free")}
            </Button>
          )}
        </div>
      )}
      {outcome && <Note tone={outcome.tone}>{outcome.text}</Note>}
    </div>
  );
}
