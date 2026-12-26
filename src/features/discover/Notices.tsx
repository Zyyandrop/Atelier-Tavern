import { useEffect } from "react";
import { BookDashed, CloudOff, WifiOff, X } from "lucide-react";
import { useFeature } from "../../modes/features";
import { updateSmallModel } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { Button, Empty, Note, useUiLanguage } from "../../ui";
import { ANY, type Filters } from "./request";
import type { Sorted } from "./results";
import { clearFilters, hasMore, loadMore, retry, setFilters, setShelf, useDiscover } from "./store";
import { genders, genres, languages, looser, sourceName, speciesList } from "./words";

/** The filters in use, each a tap away from being gone. */
export function ActiveFilters() {
  const { t } = useUiLanguage();
  const f = useDiscover((s) => s.filters);
  const request = useDiscover((s) => s.request);
  const find = (options: ReadonlyArray<{ value: string; label: React.ReactNode }>, value: string) =>
    options.find((o) => o.value === value)?.label;
  const active: Array<[label: React.ReactNode, off: Partial<Filters>] | false> = [
    f.genre !== ANY && [find(genres(), f.genre), { genre: ANY }],
    f.species !== ANY && [find(speciesList(), f.species), { species: ANY }],
    f.gender !== "all" && [t(`性别：${find(genders(), f.gender)}`, `${find(genders(), f.gender)}`), { gender: "all" }],
    f.language !== "all" && [t(`语言：${find(languages(), f.language)}`, `In ${find(languages(), f.language)}`), { language: "all" }],
    f.lorebook && [t("带世界书", "With a lorebook"), { lorebook: false }],
    f.adultOnly && [t("只看 18+", "18+ only"), { adultOnly: false }],
  ];
  const shown = active.filter((row) => row !== false);
  const words = request && (request.expanded || request.excluded.length > 0);
  if (!shown.length && !words) return null;
  return (
    <div className="discover-active">
      {shown.map(([label, off], i) => (
        <button key={i} type="button" className="discover-chip" onClick={() => setFilters(off)}
          aria-label={t(`去掉筛选：${label}`, `Remove filter: ${label}`)}>
          {label}<X aria-hidden />
        </button>
      ))}
      {shown.length > 1 && <Button kind="plain" size="small" onClick={clearFilters}>{t("全部清除", "Clear all")}</Button>}
      {words && (
        <p className="field-help">
          {request.expanded && t(`按「${request.expanded}」去找。`, `Searching for “${request.expanded}”. `)}
          {request.excluded.length > 0 && t(`不含：${request.excluded.join("、")}`, `Without: ${request.excluded.join(", ")}`)}
        </p>
      )}
    </div>
  );
}

/** Some sites gave nothing. The others are on the shelf. */
export function SilentSources() {
  const { t } = useUiLanguage();
  const answer = useDiscover((s) => s.answer);
  const loading = useDiscover((s) => s.loading !== null);
  const silent = answer?.sources.filter((source) => !source.ok) ?? [];
  if (!answer || !silent.length || silent.length === answer.sources.length) return null;
  const names = silent.map((source) => sourceName(source.source));
  return (
    <Note tone="warn" action={<Button size="small" busy={loading} onClick={retry}>{t("再试", "Retry")}</Button>}>
      {t(`${names.join("、")} 没有回应，下面是其他站点的卡。`, `No answer from ${names.join(", ")}. These are the cards of the others.`)}
    </Note>
  );
}

/** Asks again by itself as soon as the device is online. */
export function useRetryOnline(): void {
  const waiting = useDiscover((s) => s.failed !== null);
  useEffect(() => {
    if (!waiting) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [waiting]);
}

/** The whole shelf could not be read. */
export function Failure({ text }: { text: string }) {
  const { t } = useUiLanguage();
  const offline = !navigator.onLine;
  return (
    <Empty
      icon={offline ? <WifiOff /> : <CloudOff />}
      title={offline ? t("没有网络", "You are offline") : t("工坊打不开", "The workshop did not open")}
      text={text}
    >
      <Button onClick={retry}>{t("再试一次", "Try again")}</Button>
    </Empty>
  );
}

/** This build does not know where the uploads are. */
export function NoCommunity() {
  const { t } = useUiLanguage();
  return (
    <Empty
      icon={<CloudOff />}
      title={t("这个版本没有连接社区工坊", "This version has no community workshop")}
      text={t("玩家投稿的卡在这里看不到。各大站点的卡照常可用。", "Cards uploaded by players can't be shown. Those of the card sites can.")}
    >
      <Button onClick={() => setFilters({ community: false })}>{t("看各大站点", "Show the card sites")}</Button>
    </Empty>
  );
}

/** Nothing to show: says why, and offers the step that helps most. */
export function Nothing({ filters, sorted }: { filters: Filters; sorted: Sorted }) {
  const { t } = useUiLanguage();
  const more = useDiscover(hasMore);
  const answer = useDiscover((s) => s.answer);
  const canFilter = useFeature("discover.filters");
  const { smallModelConfig } = useStore(selectSettings);
  const tier = smallModelConfig.minCraftTier || "A";
  const dropped = sorted.refused.length + sorted.tooSlight;
  const allSilent = Boolean(answer?.sources.length) && answer!.sources.every((source) => !source.ok);

  if (allSilent) {
    return (
      <Empty icon={<CloudOff />} title={t("所有站点都没有回应", "None of the sites answered")}
        text={t("多半是网络的问题。检查一下网络或代理，再试一次。", "Most likely the network. Check it, or your proxy, and try again.")}>
        <Button onClick={retry}>{t("再试一次", "Try again")}</Button>
      </Empty>
    );
  }
  const shorter = tier !== "all" && !filters.community && (
    <Button onClick={() => void updateSmallModel({ minCraftTier: looser[tier] })}>{t("也看短一些的卡", "Show shorter cards too")}</Button>
  );
  if (dropped && more) {
    return (
      <Empty icon={<BookDashed />} title={t(`这一页的 ${dropped} 张都不合要求`, `None of these ${dropped} cards fit`)}
        text={t("后面还有。也可以把要求放宽一点。", "There are more pages. Or ask for a little less.")}>
        <Button onClick={loadMore}>{t("看下一页", "Next page")}</Button>
        {shorter}
      </Empty>
    );
  }
  return (
    <Empty
      icon={<BookDashed />}
      title={filters.query ? t(`没有找到「${filters.query}」`, `Nothing found for “${filters.query}”`) : t("这里还没有卡", "No cards here")}
      text={filters.query
        ? t("少写几个词，或换成种族、职业这样的常见说法。", "Use fewer words, or common ones such as a species or a trade.")
        : t("换个题材，或者放宽条件。", "Try another genre, or ask for less.")}
    >
      {filters.query && <Button onClick={() => setFilters({ query: "" })}>{t("清空搜索", "Clear the search")}</Button>}
      {canFilter && !filters.query && <Button onClick={clearFilters}>{t("清除筛选", "Clear the filters")}</Button>}
      {!canFilter && !filters.query && <Button onClick={() => setShelf("best")}>{t("回到推荐", "Back to our pick")}</Button>}
      {shorter}
    </Empty>
  );
}
