import type { ReactNode } from "react";
import { gradeCardCraft, hasAnthroPriorityTag } from "../../engine/craft-grader";
import { useFeature } from "../../modes/features";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { DiscoverCardItem } from "../../types/models";
import { useUiLanguage } from "../../ui";
import { useModelAnswers } from "./cards";
import { keyOf, verdictOf } from "./results";
import { useDiscover } from "./store";
import { amount, lorebook, openingLength, sourceName, tierName } from "./words";

type Fact = [name: string, value: ReactNode] | false | null | undefined;

function Table({ rows, className }: { rows: Fact[]; className?: string }) {
  return (
    <dl className={className ? `discover-facts ${className}` : "discover-facts"}>
      {rows.map((row) => row && (
        <div key={row[0]}><dt>{row[0]}</dt><dd>{row[1]}</dd></div>
      ))}
    </dl>
  );
}

/** What helps to choose a card, in words. */
export function Facts({ item }: { item: DiscoverCardItem }) {
  const { t, language } = useUiLanguage();
  return (
    <Table rows={[
      [t("分级", "Rating"), item.safetyReport?.nsfwFlag ? t("18+ 成人", "18+ adult") : t("没有成人标记", "Not marked adult")],
      item.firstMesLength > 0 && !item.seriesMembers && [t("开场", "Opening"), openingLength(item)],
      item.tokenCount > 0 && [t("设定", "Card"), amount(item.tokenCount)],
      [t("世界书", "Lorebook"), lorebook(item)],
      item.isEnglishLikely && language !== "en" && [t("语言", "Language"), "英文，会用中文回复"],
    ]} />
  );
}

/** How it was judged and where it is from, for those who want to know. */
export function Checks({ item }: { item: DiscoverCardItem }) {
  const { t, language } = useUiLanguage();
  const shown = useFeature("discover.checks");
  const raw = useFeature("discover.raw");
  const { smallModelConfig } = useStore(selectSettings);
  const audit = useDiscover((s) => s.audits[keyOf(item)]);
  const modelAnswers = useModelAnswers();
  if (!shown) return null;
  const zh = language !== "en";
  const craft = gradeCardCraft(item);
  const verdict = verdictOf(item, audit, smallModelConfig.styleStandard, modelAnswers);
  const updated = item.updatedAt ? new Date(item.updatedAt) : null;
  return (
    <Table className="discover-checks" rows={[
      [t("来自", "From"), sourceName(item.source)],
      Boolean(item.likes) && [t("喜欢", "Likes"), item.likes!.toLocaleString(language)],
      updated && Number.isFinite(updated.getTime()) && [t("更新", "Updated"), updated.toLocaleDateString(language)],
      [t("分量", "Depth"), <>
        {tierName(craft.tier)}
        {/* The grader explains itself in Chinese only. */}
        {zh && craft.reasons.length > 0 && <small>{craft.reasons.map((why) => why.replace(/（.*?）/g, "")).join("、")}</small>}
      </>],
      verdict?.verdict === "true_furry" && [t("兽人", "Furry"), zh ? <>{verdict.score} 分<small>{verdict.reasonZh}</small></> : `${verdict.score} / 100`],
      raw && [t("精致度", "Score"), `${craft.score} / 100`],
      raw && ["Tokens", item.tokenCount.toLocaleString(language)],
      raw && hasAnthroPriorityTag(item) && [t("排序", "Order"), t("有 Anthro 标签，排在前面", "Anthro tag, ranked higher")],
      raw && [t("编号", "Id"), <span className="mono">{item.source}:{item.remoteId}</span>],
    ]} />
  );
}
