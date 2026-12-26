import { KeyRound, Upload } from "lucide-react";
import { cardLine } from "../../engine/card-text";
import { importFiles } from "../../state/library";
import { openDialog, openSection, openSettings } from "../../state/navigation";
import { selectCardMap } from "../../state/selectors";
import { openSession, startSession } from "../../state/sessions";
import { derive, useStore } from "../../state/store";
import { Avatar, Button, FileButton, IMPORT_TYPES, useUiLanguage } from "../../ui";
import { dateTime, selectMissing } from "./room";

/** The chat that was last played. */
const selectRecent = derive([(s) => s.sessions, selectCardMap], (sessions, cards) => {
  let recent = sessions[0];
  for (const session of sessions) if (session.updatedAt > recent.updatedAt) recent = session;
  return recent ? { session: recent, card: cards.get(recent.cardId) } : null;
});

const selectNewest = derive([(s) => s.cards], (cards) =>
  cards.filter((c) => c.cardKind !== "world").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6)
);

/** No chat is open: the ways into one. */
export function NoChat() {
  const { t } = useUiLanguage();
  const recent = useStore(selectRecent);
  const cards = useStore(selectNewest);
  const missing = useStore(selectMissing);
  const setUp = (
    <Button kind={recent ? "quiet" : "primary"} icon={<KeyRound />} onClick={() => void openSettings("api")}>
      {t("接上 AI", "Connect an AI")}
    </Button>
  );
  return (
    <div className="room-none scroll">
      <div className="room-none-inner">
        {recent ? (
          <section className="none-recent">
            <Avatar card={recent.card} name={recent.card?.name ?? recent.session.title} size={96} />
            <div>
              <p className="field-help">{t("上次停在", "You left off")} {dateTime(recent.session.updatedAt)}</p>
              <h1>{recent.card?.name ?? recent.session.title}</h1>
              {recent.session.lastMessagePreview && <blockquote>{recent.session.lastMessagePreview}</blockquote>}
              <Button kind="primary" size="large" onClick={() => void openSession(recent.session.id)}>{t("接着往下", "Go on")}</Button>
            </div>
          </section>
        ) : (
          <section className="none-first">
            <h1>{t("从这里开始一段故事", "A story starts here")}</h1>
            <p>
              {missing
                ? t("先接上一个 AI 接口，再选一张角色卡，对方就会开口。", "Connect an AI first, then choose a character. They will speak first.")
                : cards.length ? t("选一个人，对方会先开口。", "Choose someone. They will speak first.")
                  : t("先找一张角色卡：工坊里有别人写好的，也可以导入你自己的。", "Find a character first: some are ready in the workshop, or import your own.")}
            </p>
          </section>
        )}
        {missing && (
          <div className="none-key">
            {recent && <p>{t("还没有接上 AI，暂时只能看以前的对话。", "No AI is connected, so for now you can only read.")}</p>}
            {setUp}
          </div>
        )}
        {cards.length > 0 && (
          <section className="none-cards">
            <h2>{recent ? t("或者，新开一段", "Or start a new one") : t("你的角色", "Your characters")}</h2>
            <ul>
              {cards.map((card) => (
                <li key={card.id}>
                  <button type="button" onClick={() => void startSession(card)}>
                    <Avatar card={card} size={44} />
                    <span><strong>{card.name}</strong>{card.tagline && <span>{cardLine(card, t("你", "you"))}</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="none-more">
          <Button kind={!recent && !cards.length && !missing ? "primary" : "quiet"} onClick={() => openSection("discover")}>
            {t("去工坊找角色", "Find one in the workshop")}
          </Button>
          <FileButton accept={IMPORT_TYPES} multiple icon={<Upload />} onFiles={(files) => void importFiles(files)}>{t("导入", "Import")}</FileButton>
          <Button kind="plain" onClick={() => openDialog("migrate")}>{t("从别的应用搬来", "Move in from another app")}</Button>
        </div>
      </div>
    </div>
  );
}
