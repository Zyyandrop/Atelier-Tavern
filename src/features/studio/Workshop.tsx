import { useMemo, useState } from "react";
import { Send } from "lucide-react";
import { isCloudWorkshopConfigured } from "../../engine/platform-http";
import { normalizeWorkshopTag } from "../../engine/workshop-tags";
import { useFeature } from "../../modes/features";
import { orderSeries } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { errorText, notify, useStore } from "../../state/store";
import type { CardExportProtectionOptions, CharacterCard, ContentRating } from "../../types/models";
import { Button, Checkbox, Field, Note, Section, Select, Switch, tr, useUiLanguage } from "../../ui";
import { finishTyping, findCard } from "./edits";
import { membersOf, SeriesOrder } from "./Notes";
import { publish, seriesObstacle } from "./release";

export const ratingOptions = (): Array<{ value: ContentRating; label: string }> => [
  { value: "12+", label: tr("12+ 所有人", "12+ Everyone") },
  { value: "16+", label: tr("16+ 有些暧昧", "16+ Some romance") },
  { value: "18+", label: tr("18+ 成人", "18+ Adult") },
  { value: "18+_intense", label: tr("18+ 成人，重口", "18+ Adult, intense") },
];

/** Puts a card, or its whole series, where others find it. */
export function Workshop({ card, protection }: { card: CharacterCard; protection: CardExportProtectionOptions }) {
  const { t } = useUiLanguage();
  const { workshopTag } = useStore(selectSettings);
  const cards = useStore((s) => s.cards);
  const inSeries = useFeature("studio.series");
  const members = useMemo(() => (inSeries ? membersOf(cards, card.seriesName) : []), [cards, card.seriesName, inSeries]);
  const [whole, setWhole] = useState(false);
  // No choice made for the author: a wrong rating shows the card to the wrong people.
  const [rating, setRating] = useState<ContentRating | "">("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState("");

  const title = t("发到社区工坊", "Publish to the workshop");
  if (!isCloudWorkshopConfigured()) {
    return (
      <Section title={title} className="studio-workshop"
        about={t("这个版本没有连上工坊，不能在线发布。可以先存成文件，再分享文件。", "This version is not connected to the workshop. Save the card as a file and share that.")}>
        {null}
      </Section>
    );
  }
  const obstacle = members.length > 1 ? seriesObstacle(members) : undefined;
  const series = whole && members.length > 1 && !obstacle;
  const unfinished = !card.name.trim() || !card.description.trim() || !card.firstMes.trim();

  const send = async () => {
    if (!rating || !(await finishTyping())) return;
    const latest = findCard(card.id);
    if (!latest) return;
    setBusy(true);
    setFailure("");
    setDone("");
    try {
      if (series) await orderSeries(members.map((m) => m.id));
      await publish(series ? members : [latest], series ? card.seriesName : undefined, { rating, workshopTag: normalizeWorkshopTag(workshopTag), protection });
      const text = series
        ? t(`系列「${card.seriesName}」共 ${members.length} 张已发布。`, `Published the series “${card.seriesName}” with ${members.length} cards.`)
        : t(`「${card.name}」已发布，在工坊里搜名字就能找到。`, `“${card.name}” is published. Search the workshop for its name.`);
      setDone(text);
      setAgreed(false);
      notify(text);
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={title} className="studio-workshop"
      about={t("别人可以搜到、下载、开玩。每 48 小时能发一张新卡，或者一整个系列。", "Others can find, download and play it. One new card or one whole series every 48 hours.")}>
      {members.length > 1 && (obstacle
        ? <p className="field-help">{obstacle}</p>
        : <Switch checked={whole} disabled={busy} onChange={setWhole}
            label={t(`整个系列一起发，共 ${members.length} 张`, `The whole series, ${members.length} cards`)}
            help={t("玩家看到的是一个系列，可以一次全部加入。", "Players see one series and can add all of it at once.")} />)}
      {series && <SeriesOrder members={members} current={card.id} />}
      <Field label={t("适合谁看", "Who it is for")} help={t("按最重的内容选。选低了会被举报下架。", "Go by the strongest content in it. Cards rated too low get reported and taken down.")}>
        <Select<ContentRating | "">
          label={t("适合谁看", "Who it is for")}
          value={rating}
          onChange={setRating}
          options={[...(rating ? [] : [{ value: "" as const, label: t("请选一个", "Pick one") }]), ...ratingOptions()]}
        />
      </Field>
      <Checkbox checked={agreed} disabled={busy} onChange={setAgreed}>
        {protection.level === "sealed"
          ? t("我知道：别人看不到内容，但加密不是绝对的，里面没有我的隐私。", "I understand: others can't read the content, but no encryption is perfect, and nothing private of mine is in it.")
          : t("我知道：所有设定和世界书都会公开，别人可以改、可以再传，里面没有我的隐私。", "I understand: all of the card and its lorebook become public, others may change it and pass it on, and nothing private of mine is in it.")}
      </Checkbox>
      <div className="studio-buttons">
        <Button icon={<Send />} busy={busy} disabled={!agreed || !rating || unfinished} onClick={() => void send()}>
          {busy ? t("正在发布", "Publishing") : t("发布", "Publish")}
        </Button>
        {!busy && (unfinished || !rating || !agreed) && !done && (
          <span className="field-help">
            {unfinished ? t("先写好名字、是谁和第一段。", "It needs a name, who it is and a first paragraph.")
              : !rating ? t("还要选适合谁看。", "Pick who it is for first.") : t("还要勾选上面那一句。", "Tick the line above first.")}
          </span>
        )}
      </div>
      {failure && <Note tone="danger">{t(`没有发出去：${failure}`, `Not published: ${failure}`)}</Note>}
      {done && <Note tone="good">{done}</Note>}
    </Section>
  );
}
