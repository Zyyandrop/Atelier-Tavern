import { ArrowRight, ChevronDown, MessageCircle } from "lucide-react";
import { useMemo } from "react";
import { useFeature } from "../../modes/features";
import { WIDE } from "../../state/navigation";
import { selectCardMap } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { CharacterCard, ChatSession } from "../../types/models";
import { Button, Empty, List, cx, useMedia, useUiLanguage, widthOf } from "../../ui";
import { begin } from "./actions";
import { ChatMore, ChatRow, chatPicture, useChatPress } from "./ChatRow";
import { Picture } from "./Picture";
import { branchName, lastLine, ownTitle, selectChatGroups, selectChats, type ChatGroup } from "./shelf";
import { setList, useList } from "./view";
import { dateWords, timeWords, useNow } from "./words";

/** Everything the rows need, looked up once for the list. */
export function useChatRows() {
  const cards = useStore(selectCardMap);
  const active = useStore((s) => s.activeSessionId);
  const writing = useStore((s) => s.stream?.sessionId);
  const wide = useMedia(WIDE);
  const showSaves = useFeature("chat.checkpoints");
  const now = useNow();
  const { t, language } = useUiLanguage();

  const members = useMemo(() => {
    const known = new Map<string, readonly CharacterCard[]>();
    return (chat: ChatSession) => {
      const key = [...(chat.memberCardIds ?? []), ...(chat.worldCardIds ?? [])].join();
      if (!known.has(key)) known.set(key, key.split(",").flatMap((id) => cards.get(id) ?? []));
      return known.get(key);
    };
  }, [cards]);

  return useMemo(() => {
    const props = (chat: ChatSession) => ({
      chat,
      card: cards.get(chat.cardId),
      members: chat.isGroup ? members(chat) : undefined,
      title: chat.title,
      when: timeWords(chat.updatedAt, now),
      // On a phone the list and the open chat are never on screen together.
      current: wide && chat.id === active,
      writing: chat.id === writing,
      saves: showSaves ? chat.checkpoints?.length : 0,
    });
    /** Under a chat with the same character the name says nothing: the storyline does, or the day it began. */
    const plain = (chat: ChatSession, series: boolean) => {
      const card = cards.get(chat.cardId);
      const own = ownTitle(chat, card) || branchName(chat)
        || t(`${dateWords(chat.createdAt, now)}开始的`, `Started ${dateWords(chat.createdAt, now)}`);
      return { ...props(chat), title: series ? chat.title : own, picture: series };
    };
    return { props, plain, active };
  }, [cards, members, active, writing, wide, showSaves, now, t, language]);
}

type Rows = ReturnType<typeof useChatRows>;

/** The other chats with the same character or from the same series. Closed until asked for. */
function Others({ group, rows }: { group: ChatGroup; rows: Rows }) {
  const { t } = useUiLanguage();
  const chosen = useList("opened")[group.key];
  const { series, others, fresh } = group;
  if (!others.length && !fresh.length) return null;
  const open = chosen ?? others.some((chat) => chat.id === rows.active);
  const label = [
    series,
    others.length > 0 && t(`另外 ${others.length} 段对话`, `${others.length} more ${others.length === 1 ? "chat" : "chats"}`),
    fresh.length > 0 && t(`${fresh.length} 位还没聊过`, `${fresh.length} not met yet`),
  ].filter(Boolean).join(" · ");
  return (
    <li className={cx("chat-others", open && "is-open")}>
      <button
        type="button"
        className="chat-unfold"
        data-stop=""
        tabIndex={-1}
        aria-expanded={open}
        onClick={() => setList((now) => ({ opened: { ...now.opened, [group.key]: !open } }))}
      >
        <span>{label}</span>
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <List>
          {others.map((chat) => <ChatRow key={chat.id} {...rows.plain(chat, Boolean(series))} />)}
          {fresh.map((card) => (
            <li key={card.id} className="row chat-row chat-fresh">
              <button type="button" className="row-main" data-stop="" tabIndex={-1} onClick={() => void begin(card)}>
                <span className="row-lead"><Picture card={card} /></span>
                <span className="row-text">
                  <span className="row-line"><span className="row-title">{card.name}</span></span>
                  <span className="row-sub">{t("还没聊过，点一下开始", "Not met yet. Tap to begin")}</span>
                </span>
              </button>
            </li>
          ))}
        </List>
      )}
    </li>
  );
}

/** The last page of the story one was in, to go on with one tap. On a phone; some looks have it on every screen. */
function GoOn({ chat, rows, className }: { chat: ChatSession; rows: Rows; className?: string }) {
  const { t } = useUiLanguage();
  const { card, members, when, writing, current } = rows.props(chat);
  const { press } = useChatPress(chat);
  // The number it was given when it began
  const number = useStore((s) => s.sessions.filter((other) => other.createdAt <= chat.createdAt).length);
  const [, name, dot, part] = /^(.+?)(?:(\s[•·]\s)(.+))?$/s.exec(chat.title) ?? [null, chat.title];
  return (
    <li className={cx("go-on", current && "is-current", className)} data-open={rows.active === chat.id || undefined}>
      <button type="button" className="go-on-main" {...press}>
        <span className="go-on-picture">{chatPicture({ chat, card, members })}</span>
        <span className="go-on-number only-1999" aria-hidden>No. {String(number).padStart(2, "0")}</span>
        <span className="go-on-text">
          <span className="go-on-title" data-long={widthOf(name) > 5.2 ? "very" : widthOf(name) > 4 ? "" : undefined}><span className="go-on-name">{name}</span>{part && <span className="go-on-story"><span className="go-on-dot">{dot}</span><span className="go-on-part">{part}</span></span>}</span>
          <span className="go-on-line">{lastLine(chat, card)}</span>
          <span className="go-on-foot">
            <span className="go-on-label">
              {writing ? t("正在写…", "Writing…") : t("接着玩", "Go on")}
              <ArrowRight aria-hidden />
              <span className="go-on-word only-1999" aria-hidden>RESUME</span>
            </span>
            <span className="row-meta">{when}</span>
          </span>
        </span>
      </button>
      <ChatMore chat={chat} />
      <div className="go-on-last only-2077" aria-hidden><p>{lastLine(chat, card)}</p><span className="figure">{when}</span></div>
    </li>
  );
}

export function Chats() {
  const { t } = useUiLanguage();
  const groups = useStore(selectChatGroups);
  const chats = useStore(selectChats);
  const wide = useMedia(WIDE);
  const rows = useChatRows();
  if (!chats.length) {
    return (
      <Empty
        icon={<MessageCircle />}
        title={t("还没有开始的故事", "No story yet")}
        text={t("挑一位角色，故事从第一句话开始。", "Pick a character. A story begins with a first line.")}
      >
        <Button kind="primary" onClick={() => setList({ view: "cards" })}>{t("去挑一位", "Pick one")}</Button>
      </Empty>
    );
  }
  return (
    <List className="chats" label={t("对话", "Chats")}>
      {groups.map((group, i) => [
        i > 0
          ? <ChatRow key={group.latest.id} {...rows.props(group.latest)} />
          : [
            wide && <ChatRow key={group.latest.id} {...rows.props(group.latest)} className="not-1999" />,
            <GoOn key={`go-on-${group.latest.id}`} chat={group.latest} rows={rows} className={wide ? "only-1999" : undefined} />,
          ],
        <Others key={`others-${group.key}`} group={group} rows={rows} />,
      ])}
    </List>
  );
}
