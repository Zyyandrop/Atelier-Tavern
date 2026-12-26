import { useRef, useState, type RefObject } from "react";
import {
  Bookmark, ChevronLeft, ChevronRight, Copy, Ellipsis, Eye, EyeOff, FileCode2, GitBranch, Info, Pencil, RotateCw,
  Scissors, StepForward, Trash2,
} from "lucide-react";
import { useFeature } from "../../modes/features";
import { continueReply, regenerate } from "../../state/generation";
import { deleteMessage, swipeMessage, toggleExcluded, truncateAfter } from "../../state/messages";
import { branchFromMessage, saveCheckpoint } from "../../state/sessions";
import { useStore } from "../../state/store";
import type { ChatMessage } from "../../types/models";
import { confirmDelete, cx, IconButton, Menu, tr, useUiLanguage, type MenuItem } from "../../ui";
import { copyText, dateTime, selectWriting, useRoom } from "./room";

/** The opening is part of the card: it has versions, but nothing to write it again from. */
export const canRewrite = (message: ChatMessage) => message.role === "assistant" && message.seq > 0;

async function askDelete(message: ChatMessage): Promise<void> {
  const versions = message.swipes.length;
  const yes = await confirmDelete(
    tr("删除这一条？", "Delete this message?"),
    versions > 1
      ? tr(`它的 ${versions} 个版本会一起删掉，不能恢复。`, `All ${versions} versions of it go too. This can't be undone.`)
      : tr("删掉后不能恢复。", "This can't be undone.")
  );
  if (yes) await deleteMessage(message.id);
}

async function askTruncate(message: ChatMessage, later: number): Promise<void> {
  const yes = await confirmDelete(
    tr(`删除之后的 ${later} 条？`, `Delete the ${later} messages after it?`),
    tr("故事会停在这一条。删掉后不能恢复；想留着原来的，可以改用分支。",
      "The story will end here. This can't be undone. To keep what follows, make a branch instead.")
  );
  if (yes) await truncateAfter(message.id);
}

/** Everything one can do with a turn. */
export function TurnMenu({ message, name, text, open, onClose, anchor }: {
  message: ChatMessage;
  name: string;
  /** As it is shown */
  text: string;
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
}) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const busy = useStore(selectWriting);
  const later = useStore((s) => s.messages.reduce((n, m) => n + (m.seq > message.seq ? 1 : 0), 0));
  const [canContinue, canBranch, canSave, canExclude, seesRaw, seesRequest] = [
    useFeature("chat.continue"), useFeature("chat.branch"), useFeature("chat.checkpoints"),
    useFeature("chat.exclude"), useFeature("chat.rawBlocks"), useFeature("chat.request"),
  ];
  const reply = message.role === "assistant";
  const raw = (message.swipes[message.activeSwipeIndex] ?? message.swipes[0]).content;
  const items: Array<MenuItem | false> = [
    canRewrite(message) && { label: t("重写", "Rewrite"), icon: <RotateCw />, disabled: busy, onSelect: () => void regenerate(message.id) },
    reply && canContinue && {
      label: t("从末尾续写", "Continue from its end"), icon: <StepForward />, disabled: busy,
      onSelect: () => void continueReply(message.id),
    },
    { label: t("编辑", "Edit"), icon: <Pencil />, disabled: busy, onSelect: () => room.edit(message.id) },
    { label: t("复制", "Copy"), icon: <Copy />, onSelect: () => void copyText(text) },
    seesRaw && reply && { label: t("复制原文", "Copy the raw text"), icon: <FileCode2 />, onSelect: () => void copyText(raw) },
    canBranch && {
      label: t("从这里开分支", "Branch from here"), icon: <GitBranch />, disabled: busy, separated: true,
      onSelect: () => void branchFromMessage(message.id),
    },
    canSave && { label: t("存档到这里", "Save up to here"), icon: <Bookmark />, onSelect: () => void saveCheckpoint(undefined, message.id) },
    canExclude && {
      label: message.excludedFromContext ? t("恢复发给模型", "Send to the model again") : t("不再发给模型", "Keep from the model"),
      icon: message.excludedFromContext ? <Eye /> : <EyeOff />, onSelect: () => void toggleExcluded(message.id),
    },
    { label: t("详情", "Details"), icon: <Info />, onSelect: () => room.open({ name: "turn", id: message.id }) },
    seesRequest && reply && {
      label: t("看这轮发出的请求", "See the request"), icon: <FileCode2 />, onSelect: () => room.open({ name: "request", id: message.id }),
    },
    later > 0 && {
      label: t(`删除之后的 ${later} 条`, `Delete the ${later} after it`), icon: <Scissors />, danger: true, separated: true,
      disabled: busy, onSelect: () => void askTruncate(message, later),
    },
    {
      label: t("删除这一条", "Delete"), icon: <Trash2 />, danger: true, separated: later === 0,
      disabled: busy, onSelect: () => void askDelete(message),
    },
  ];
  return <Menu open={open} onClose={onClose} anchor={anchor} title={`${name} · ${dateTime(message.createdAt)}`} items={items} />;
}

/** The button for the menu. The menu itself is made when it is first asked for. */
export function TurnMore({ message, name, text, className }: {
  message: ChatMessage;
  name: string;
  text: string;
  className?: string;
}) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState<boolean>();
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton
        ref={ref} size="small" className={className} label={t("更多操作", "More actions")}
        aria-haspopup="menu" aria-expanded={Boolean(open)} onClick={() => setOpen(!open)}
      >
        <Ellipsis />
      </IconButton>
      {open !== undefined && (
        <TurnMenu message={message} name={name} text={text} open={open} onClose={() => setOpen(false)} anchor={ref} />
      )}
    </>
  );
}

export function Versions({ message }: { message: ChatMessage }) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const busy = useStore(selectWriting);
  const count = message.swipes.length;
  if (count < 2) return null;
  const turn = (by: number) => {
    room.pin();
    void swipeMessage(message.id, by);
  };
  const at = message.activeSwipeIndex + 1;
  return (
    <span className="versions" role="group" aria-label={t("版本", "Versions")}>
      <IconButton size="small" label={t("上一个版本", "Previous version")} disabled={busy || at === 1} onClick={() => turn(-1)}>
        <ChevronLeft />
      </IconButton>
      <span className="figure" aria-live="polite">{at}/{count}</span>
      <IconButton size="small" label={t("下一个版本", "Next version")} disabled={busy || at === count} onClick={() => turn(1)}>
        <ChevronRight />
      </IconButton>
    </span>
  );
}

/** The tools at the foot of a turn: always there under the last reply, else for the turn in hand. */
export function TurnTools({ message, name, text, last, floating }: {
  message: ChatMessage;
  name: string;
  text: string;
  last: boolean;
  floating?: boolean;
}) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const busy = useStore(selectWriting);
  const canContinue = useFeature("chat.continue");
  const reply = message.role === "assistant";
  return (
    <div className={cx("turn-tools", floating && "is-floating")} role="toolbar" aria-label={t("这一条的操作", "Actions for this message")}>
      {canRewrite(message) && (
        <button type="button" className="tool" disabled={busy} onClick={() => void regenerate(message.id)}>
          <RotateCw /><span>{t("重写", "Rewrite")}</span>
        </button>
      )}
      {reply && <Versions message={message} />}
      {reply && last && canContinue && (
        <button type="button" className="tool" disabled={busy} onClick={() => void continueReply(message.id)}>
          <StepForward /><span>{t("续写", "Continue")}</span>
        </button>
      )}
      <button type="button" className="tool" disabled={busy} onClick={() => room.edit(message.id)}>
        <Pencil /><span>{t("编辑", "Edit")}</span>
      </button>
      {!(last && reply) && (
        <button type="button" className="tool" onClick={() => void copyText(text)}>
          <Copy /><span>{t("复制", "Copy")}</span>
        </button>
      )}
      <TurnMore message={message} name={name} text={text} />
    </div>
  );
}
