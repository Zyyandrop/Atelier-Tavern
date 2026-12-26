import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import { useChatAppearance } from "../../hooks/useChatAppearance";
import { useMode } from "../../modes/features";
import { holdAutopilot, sendFromPlayer, typeInComposer } from "../../state/autopilot";
import { useBackLayer } from "../../state/navigation";
import { selectCard, selectSession } from "../../state/selectors";
import { getState, useStore } from "../../state/store";
import { cx, Note, useUiLanguage } from "../../ui";
import "./room.css";
import "./turn.css";
import "./composer.css";
import "./sheets.css";
import { Composer } from "./Composer";
import { NoChat } from "./NoChat";
import { RoomContext, type RoomActions, type RoomSheet } from "./room";
import { RoomHead } from "./RoomHead";
import { Search } from "./Search";
import { AutopilotSheet } from "./sheets/AutopilotSheet";
import { CostSheet } from "./sheets/CostSheet";
import { PictureSheet } from "./sheets/PictureSheet";
import { ReplySheet } from "./sheets/ReplySheet";
import { RequestSheet } from "./sheets/RequestSheet";
import { SavesSheet } from "./sheets/SavesSheet";
import { TurnSheet } from "./sheets/TurnSheet";
import { Thread, type ThreadHandle } from "./Thread";
import { TitleCard } from "./TitleCard";

/** The room a story is played in. */
export function Room() {
  const session = useStore(selectSession);
  return session ? <OpenRoom key={session.id} sessionId={session.id} /> : <NoChat />;
}

function OpenRoom({ sessionId }: { sessionId: string }) {
  const { t } = useUiLanguage();
  const mode = useMode();
  const card = useStore(selectCard);
  const isGroup = useStore((s) => Boolean(selectSession(s)?.isGroup));
  // It stays while its window closes.
  const [sheet, setSheet] = useState<RoomSheet & { times: number }>();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [away, setAway] = useState(false);
  const [speakerId, setSpeakerId] = useState<string>();
  const speaker = useRef(speakerId);
  speaker.current = speakerId;
  const thread = useRef<ThreadHandle>(null);
  const { appearance, customUrl, save } = useChatAppearance(sessionId);
  const cardUrl = useAssetUrl(card?.backgroundAssetId);
  const url = (appearance?.image ? customUrl : cardUrl) ?? undefined;
  const pictured = Boolean(url && (appearance?.enabled ?? true));

  const actions = useMemo<RoomActions>(() => ({
    open: (next) => {
      setSheet((before) => ({ ...next, times: (before?.times ?? 0) + 1 }));
      setOpen(true);
    },
    select: setSelected,
    edit: (id) => {
      if (id) thread.current?.keep(id);
      setSelected(null);
      setEditing(id);
    },
    take: (text) => {
      const now = getState().composer.trim();
      typeInComposer(now ? `${now}\n${text}` : text);
      document.querySelector<HTMLElement>(".composer-text")?.focus();
    },
    send: (text, usage) => {
      setSelected(null);
      void sendFromPlayer(text, speaker.current, usage);
    },
    pin: () => thread.current?.pin(),
    toEnd: () => thread.current?.toEnd(),
  }), []);

  // Nothing is written on while the player reads further up, changes something or looks elsewhere.
  const held = away || open || editing !== null || viewing;
  useEffect(() => holdAutopilot(held), [held]);
  useEffect(() => () => holdAutopilot(true), []);

  useBackLayer(selected !== null, () => setSelected(null));
  const show = useCallback((id: string) => thread.current?.show(id) ?? null, []);
  const close = () => setOpen(false);
  // A window begins anew each time it is opened.
  const again = sheet?.times;
  const part = { open, onClose: close };

  return (
    <RoomContext value={actions}>
      <div
        className={cx("room", pictured && "has-picture", viewing && "is-viewing", editing && "is-editing")}
        data-mode={mode}
        style={{ "--picture": (appearance?.opacity ?? 35) / 100 } as React.CSSProperties}
      >
        {pictured && <img className="room-picture" src={url} alt="" data-fit={appearance?.fit ?? "cover"} />}
        <RoomHead onSearch={() => setSearching(true)} />
        {searching && <Search onClose={() => setSearching(false)} show={show} />}
        <div className="room-body">
          <Thread ref={thread} sessionId={sessionId} selected={selected} editing={editing} speakerId={speakerId} onAway={setAway} />
        </div>
        {!card && !isGroup
          ? <div className="composer"><div className="composer-inner"><Note>{t("这张卡已经删除，这段对话只能看了。", "The card was deleted. This chat can only be read.")}</Note></div></div>
          : <Composer speakerId={speakerId} onSpeaker={setSpeakerId} away={away} />}
        <TitleCard sessionId={sessionId} />
        {viewing && url && (
          <PictureView url={url} fit={appearance?.fit ?? "cover"} onClose={() => setViewing(false)} />
        )}
      </div>
      {sheet?.name === "reply" && <ReplySheet key={again} {...part} speakerId={speakerId} />}
      {sheet?.name === "saves" && <SavesSheet key={again} {...part} />}
      {sheet?.name === "costs" && <CostSheet key={again} {...part} />}
      {sheet?.name === "autopilot" && <AutopilotSheet key={again} {...part} />}
      {sheet?.name === "picture" && (
        <PictureSheet
          key={again} {...part} card={card ?? undefined} url={url} appearance={appearance} save={save}
          onView={() => {
            close();
            setViewing(true);
          }}
        />
      )}
      {sheet?.name === "turn" && <TurnSheet key={again} {...part} id={sheet.id} />}
      {sheet?.name === "request" && <RequestSheet key={again} {...part} id={sheet.id} />}
    </RoomContext>
  );
}

/** The picture alone. A tap brings the room back. */
function PictureView({ url, fit, onClose }: { url: string; fit: string; onClose: () => void }) {
  const { t } = useUiLanguage();
  useBackLayer(true, onClose);
  return (
    <button type="button" className="picture-alone" autoFocus onClick={onClose} aria-label={t("回到对话", "Back to the chat")}>
      <img src={url} alt={t("背景图", "Background")} data-fit={fit} />
      <span>{t("点一下回到对话", "Tap to go back")}</span>
    </button>
  );
}
