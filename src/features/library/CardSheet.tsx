import { ArrowRight, Download, Lock, PenLine, Play, Trash2, Users } from "lucide-react";
import { isSealedCard } from "../../engine/card-crypto";
import { cardLine } from "../../engine/card-text";
import { useFeature } from "../../modes/features";
import { openDialog, openStudio } from "../../state/navigation";
import { selectCardMap, selectLorebookCounts } from "../../state/selectors";
import { openSession } from "../../state/sessions";
import { useStore } from "../../state/store";
import type { CharacterCard, StorylineItem } from "../../types/models";
import { Button, List, Row, Section, Sheet, Tag, useUiLanguage } from "../../ui";
import { begin, closeWindows, removeCard } from "./actions";
import { CardTile } from "./Cards";
import { Picture } from "./Picture";
import { selectLastChats, selectShelf, seriesMembers } from "./shelf";
import { setList, useLast, useList } from "./view";

/** The storylines in their order, under the names of their parts if there are several. */
function Storylines({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const lines = [...(card.storylines ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  if (!lines.length) return null;
  const parts = new Map<string, StorylineItem[]>();
  for (const line of lines) parts.set(line.partition, [...(parts.get(line.partition) ?? []), line]);
  return (
    <Section title={t("从哪条故事线开始", "Pick a storyline")} className="card-stories">
      {[...parts].map(([part, items]) => (
        <div key={part}>
          {parts.size > 1 && part && <p className="card-stories-part">{part}</p>}
          <List>
            {items.map((line) => (
              <Row
                key={line.id}
                className="card-story"
                title={line.title}
                text={line.summary}
                end={<ArrowRight className="card-story-arrow" aria-hidden />}
                onClick={() => void begin(card, line)}
              />
            ))}
          </List>
        </div>
      ))}
    </Section>
  );
}

/** One card: who it is, and everything one can begin with it. */
export function CardSheet() {
  const { t } = useUiLanguage();
  const cardId = useList("cardId");
  const found = useStore((s) => (cardId ? selectCardMap(s).get(cardId) : undefined));
  const card = useLast(found);
  const last = useStore((s) => (card ? selectLastChats(s).get(card.id) : undefined));
  const lore = useStore((s) => (card ? selectLorebookCounts(s)[card.id] : 0));
  const [mayEdit, mayExport, details] = [useFeature("studio.edit"), useFeature("library.export"), useFeature("library.details")];
  if (!card) return null;

  const sealed = isSealedCard(card);
  const world = card.cardKind === "world";
  const facts = [
    card.species,
    card.creator && card.creator !== "Local" && t(`作者 ${card.creator}`, `By ${card.creator}`),
    details && Boolean(lore) && t(`${lore} 条世界书`, `${lore} lorebook entries`),
    details && card.englishLosslessCn && t("英文卡，用中文回复", "English card, replies in Chinese"),
  ].filter(Boolean);
  const groupWith = () => {
    closeWindows();
    setList({ group: { title: "", ids: [card.id] } });
    openDialog("group");
  };

  return (
    <Sheet
      open={Boolean(found)}
      onClose={() => setList({ cardId: undefined })}
      title={card.name}
      className="card-sheet"
      footer={
        last ? (
          <>
            <Button onClick={() => void begin(card)}>{t("新开一局", "New chat")}</Button>
            <Button
              kind="primary"
              icon={<ArrowRight />}
              onClick={() => {
                closeWindows();
                void openSession(last.id);
              }}
            >
              {t("接着上次", "Go on")}
            </Button>
          </>
        ) : (
          <Button kind="primary" icon={<Play />} onClick={() => void begin(card)}>
            {world ? t("从这里开始", "Begin here") : t("开始聊", "Start chatting")}
          </Button>
        )
      }
    >
      <div className={world ? "card-intro is-world" : "card-intro"}>
        <Picture card={card} />
        <div className="card-intro-text">
          {card.tagline && <p className="card-tagline">{cardLine(card, t("你", "you"))}</p>}
          {facts.length > 0 && <p className="card-facts">{facts.join(" · ")}</p>}
          {card.seriesName && (
            <button type="button" className="card-series" onClick={() => setList({ cardId: undefined, series: card.seriesName })}>
              {t(`${card.seriesName}系列`, `Series: ${card.seriesName}`)}
            </button>
          )}
          {details && card.tags.length > 0 && (
            <p className="card-tags">{card.tags.slice(0, 6).map((tag) => <Tag key={tag}>{tag}</Tag>)}</p>
          )}
        </div>
      </div>
      {sealed && (
        <p className="card-sealed">
          <Lock aria-hidden />
          {t("作者把这张卡保护起来了：可以玩，不能看设定，也不能导出。", "The author protects this card: you can play it, but not read or export it.")}
        </p>
      )}
      <Storylines card={card} />
      <div className="card-tools">
        {world && <Button kind="plain" size="small" icon={<Users />} onClick={groupWith}>{t("拉人进来群聊", "Start a group here")}</Button>}
        {mayEdit && (
          <Button kind="plain" size="small" icon={<PenLine />} onClick={() => {
            closeWindows();
            void openStudio(card.id);
          }}>{t("去创作里打开", "Open in the studio")}</Button>
        )}
        {mayExport && !sealed && (
          <Button kind="plain" size="small" icon={<Download />} onClick={() => setList({ exportId: card.id })}>{t("导出", "Export")}</Button>
        )}
        <Button kind="plain" size="small" className="card-delete" icon={<Trash2 />} onClick={() => void removeCard(card)}>{t("删除", "Delete")}</Button>
      </div>
    </Sheet>
  );
}

/** A series: its cards in their order. */
export function SeriesSheet() {
  const { t } = useUiLanguage();
  const asked = useList("series");
  const name = useLast(asked) ?? "";
  const shelf = useStore(selectShelf);
  const lastChats = useStore(selectLastChats);
  const cards = seriesMembers(shelf, name);
  const chats = cards.flatMap((card) => lastChats.get(card.id) ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
  const lastCard = cards.find((card) => card.id === chats[0]?.cardId);
  const [first] = cards;
  return (
    <Sheet
      open={asked !== undefined && cards.length > 0}
      onClose={() => setList({ series: undefined })}
      title={name}
      className="series-sheet"
      footer={
        lastCard ? (
          <Button kind="primary" icon={<ArrowRight />} onClick={() => {
            closeWindows();
            void openSession(chats[0].id);
          }}>{t(`接着和${lastCard.name}聊`, `Go on with ${lastCard.name}`)}</Button>
        ) : first && (
          <Button kind="primary" icon={<Play />} onClick={() => void begin(first)}>{t(`从${first.name}开始`, `Begin with ${first.name}`)}</Button>
        )
      }
    >
      <ul className="tiles">{cards.map((card) => <CardTile key={card.id} card={card} />)}</ul>
    </Sheet>
  );
}
