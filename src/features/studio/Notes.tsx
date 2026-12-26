import { useMemo } from "react";
import { orderSeries, setCardSeries } from "../../state/data";
import { useFeature } from "../../modes/features";
import { openStudio } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Avatar, cx, Field, promptText, Row, Section, Select, Sortable, tr, useUiLanguage } from "../../ui";
import { editCard, enqueue } from "./edits";
import { Line, Words, Writing } from "./fields";
import { kindName } from "./text";

/** What is not part of the story: for finding the card, and for those who get it. */
export function Notes({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const { workshopTag } = useStore(selectSettings);
  const series = useFeature("studio.series");
  return (
    <>
      <Words
        label={t("标签", "Tags")} words={card.tags} example={t("兽人，治愈，慢热", "anthro, comfort, slow burn")}
        save={(tags) => void editCard(card.id, { tags })}
        help={t(`按题材写三到六个。发布时会自动加上 #${workshopTag}。`, `Three to six by theme. #${workshopTag} is added when you publish.`)}
      />
      <Writing
        label={t("写给玩家的话", "A note to the player")} rows={4}
        value={card.creatorNotes} save={(creatorNotes) => void editCard(card.id, { creatorNotes })}
        example={t("适合长回复。想快点进故事，就从「末班船」那条线开始。", "Works best with long replies. To get into the story quickly, start with “The last boat”.")}
        help={t("怎么玩、配什么设置。模型看不到这里。", "How to play it and with which settings. The model does not see this.")}
      />
      <div className="studio-pair">
        <Line label={t("作者", "Author")} value={card.creator} save={(creator) => void editCard(card.id, { creator })} example={t("你的笔名", "Your pen name")} />
        <Line label={t("版本", "Version")} value={card.characterVersion} save={(characterVersion) => void editCard(card.id, { characterVersion })} example="1.0" />
      </div>
      {series && <Series card={card} />}
    </>
  );
}

const NONE = "-";
const NEW = "+";

/** The cards of a series, in the order they are read. */
export function membersOf(cards: readonly CharacterCard[], name?: string): CharacterCard[] {
  const key = name?.trim().toLowerCase();
  if (!key) return [];
  const last = Number.MAX_SAFE_INTEGER;
  return cards
    .filter((c) => c.seriesName?.trim().toLowerCase() === key)
    .sort((a, b) => (a.seriesOrder ?? last) - (b.seriesOrder ?? last) || a.createdAt - b.createdAt);
}

export function Series({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const cards = useStore((s) => s.cards);
  const names = useMemo(
    () => [...new Set(cards.flatMap((c) => (c.seriesName ? [c.seriesName] : [])))].sort((a, b) => a.localeCompare(b)),
    [cards]
  );
  const members = useMemo(() => membersOf(cards, card.seriesName), [cards, card.seriesName]);
  const choose = async (value: string) => {
    let name: string | null = value === NONE ? "" : value;
    if (value === NEW) {
      name = await promptText({
        title: tr("新系列叫什么？", "What is the new series called?"), confirm: tr("建立系列", "Create"),
        input: { placeholder: tr("海雾镇的故事", "Tales from Seafog") },
      });
    }
    if (name !== null) await enqueue(() => setCardSeries(card.id, name));
  };
  return (
    <Section title={t("系列", "Series")} className="studio-series"
      about={t("几张卡讲同一个故事时，放进一个系列，可以整套发布。", "When several cards tell one story, put them in a series. It can be published as a whole.")}>
      <Field label={t("属于哪个系列", "Belongs to")}>
        <Select
          label={t("属于哪个系列", "Belongs to")}
          value={card.seriesName ?? NONE}
          onChange={(value) => void choose(value)}
          options={[
            { value: NONE, label: t("不属于系列", "No series") },
            ...names.map((name) => ({ value: name, label: name })),
            { value: NEW, label: t("新建系列…", "New series…") },
          ]}
        />
      </Field>
      {members.length > 1 && <SeriesOrder members={members} current={card.id} />}
    </Section>
  );
}

export function SeriesOrder({ members, current }: { members: CharacterCard[]; current: string }) {
  const { t } = useUiLanguage();
  return (
    <Field label={t("阅读顺序", "Reading order")}>
      <Sortable
        className="list studio-series-list"
        items={members}
        onMove={(ids) => void enqueue(() => orderSeries(ids))}
        render={(member, handle) => (
          <ul>
            <Row
              className={cx("studio-member", member.id === current && "is-this")}
              lead={<Avatar card={member} size={36} />}
              title={member.name}
              text={member.id === current ? t("正在写的这张", "The one you are writing") : kindName(member)}
              onClick={member.id === current ? undefined : () => void openStudio(member.id)}
              end={handle}
            />
          </ul>
        )}
      />
    </Field>
  );
}
