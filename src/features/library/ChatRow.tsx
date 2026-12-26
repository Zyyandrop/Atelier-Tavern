import { memo, useRef, type HTMLAttributes } from "react";
import { Bookmark, Ellipsis, GitBranch } from "lucide-react";
import { useLongPress } from "../../hooks/useLongPress";
import { openSession } from "../../state/sessions";
import type { CharacterCard, ChatSession } from "../../types/models";
import { IconButton, Row, cx, useUiLanguage } from "../../ui";
import { removeChat, renameChat } from "./actions";
import { GroupPicture, Picture } from "./Picture";
import { branchName, lastLine } from "./shelf";
import { setList } from "./view";

export interface ChatRowProps {
  chat: ChatSession;
  card?: CharacterCard;
  /** Everyone in a group chat */
  members?: readonly CharacterCard[];
  title: string;
  /** When, in words */
  when: string;
  current?: boolean;
  /** A reply is being written there right now */
  writing?: boolean;
  /** How many saves to tell of */
  saves?: number;
  picture?: boolean;
  className?: string;
}

export const chatPicture = ({ chat, card, members }: Pick<ChatRowProps, "chat" | "card" | "members">) =>
  chat.isGroup ? <GroupPicture cards={members ?? []} name={chat.title} /> : <Picture card={card} name={chat.title} />;

/** Opens the menu of a chat beside the button that stands for it. */
export const openChatMenu = (chatId: string, near: EventTarget): void => {
  const row = (near as HTMLElement).closest(".chat-row, .go-on");
  setList({ menu: { chatId, anchor: row?.querySelector<HTMLElement>(".chat-more") ?? (near as HTMLElement) } });
};

/** What a row and the big one at the top have in common: press, hold, right click, keys. */
export function useChatPress(chat: ChatSession) {
  const hold = useLongPress();
  const row = useRef<HTMLElement>(null);
  const held = hold.bind<HTMLElement>(() => row.current && openChatMenu(chat.id, row.current));
  const open = () => void openSession(chat.id);
  const press: HTMLAttributes<HTMLElement> & { "data-stop": string } = {
    ...held,
    "data-stop": "",
    tabIndex: -1,
    onPointerDown(e) {
      row.current = e.currentTarget;
      held.onPointerDown(e);
    },
    onContextMenu(e) {
      row.current = e.currentTarget;
      held.onContextMenu(e);
    },
    onClick: (e) => void (hold.consumeClick(e) || open()),
    onKeyDown(e) {
      if (e.key === "Delete") void removeChat(chat);
      else if (e.key === "F2") void renameChat(chat);
    },
  };
  return { open, press };
}

export function ChatMore({ chat }: { chat: ChatSession }) {
  const { t } = useUiLanguage();
  return (
    <IconButton
      size="small"
      className="chat-more"
      label={t(`「${chat.title}」的更多操作`, `More for “${chat.title}”`)}
      title={t("更多", "More")}
      aria-haspopup="menu"
      tabIndex={-1}
      onClick={(e) => openChatMenu(chat.id, e.currentTarget)}
    >
      <Ellipsis />
    </IconButton>
  );
}

/** One chat of the list. */
export const ChatRow = memo(function ChatRow({
  chat, card, members, title, when, current, writing, saves, picture = true, className,
}: ChatRowProps) {
  const { t } = useUiLanguage();
  const { open, press } = useChatPress(chat);
  const branch = branchName(chat);
  return (
    <Row
      className={cx("chat-row", !picture && "is-plain", className)}
      lead={picture && chatPicture({ chat, card, members })}
      title={title}
      meta={when}
      text={
        <>
          {branch !== undefined && (
            <span className="chat-mark" title={t("分支", "Branch")}><GitBranch aria-label={t("分支", "Branch")} /></span>
          )}
          {Boolean(saves) && (
            <span className="chat-mark" title={t(`${saves} 个存档`, `${saves} saves`)}>
              <Bookmark aria-hidden /><span className="figure">{saves}</span>
            </span>
          )}
          {writing ? <span className="chat-writing">{t("正在写…", "Writing…")}</span> : lastLine(chat, card)}
        </>
      }
      end={<ChatMore chat={chat} />}
      current={current}
      onClick={open}
      press={press}
    />
  );
});
