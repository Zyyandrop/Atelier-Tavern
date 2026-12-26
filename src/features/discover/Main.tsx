import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Dices, Link2, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useFeature } from "../../modes/features";
import { WIDE } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { DiscoverCardItem } from "../../types/models";
import { Button, IconButton, Menu, Note, PageHead, Sheet, TabPanel, Tabs, useMedia, useUiLanguage } from "../../ui";
import { useModelAnswers } from "./cards";
import { CardSheet } from "./CardSheet";
import { Filters } from "./Filters";
import { Foot } from "./Foot";
import { LinkImport } from "./LinkImport";
import { ActiveFilters, Failure, NoCommunity, Nothing, SilentSources, useRetryOnline } from "./Notices";
import { ANY, buildRequest, filtersFor, furryOnly, hasCommunity, NO_FILTERS, type Filters as Choice } from "./request";
import { sortOut } from "./results";
import { Search } from "./Search";
import { Placeholders, Shelf } from "./Shelf";
import { Sources } from "./Sources";
import { checkPages, ensure, followRules, jumpTo, place, refresh, setFilters, setShelf, useDiscover } from "./store";
import { cardCount, genres, shelves, sorts } from "./words";

/** How many filters differ from the usual, for the button that hides them on a phone. */
const countFilters = (f: Choice): number =>
  [f.genre !== ANY, f.species !== ANY, f.gender !== "all", f.language !== "all", f.lorebook, f.adultOnly,
    furryOnly(f) !== furryOnly({ ...NO_FILTERS, community: f.community })].filter(Boolean).length;

function useResults() {
  const canFilter = useFeature("discover.filters");
  const own = useDiscover((s) => s.filters);
  const shelf = useDiscover((s) => s.shelf);
  const pages = useDiscover((s) => s.pages);
  const audits = useDiscover((s) => s.audits);
  const asked = useDiscover((s) => s.request);
  const { contentRating, smallModelConfig, blockedAuthors } = useStore(selectSettings);
  const apiKey = useStore(selectApiPreset)?.apiKey;
  const modelAnswers = useModelAnswers();
  const filters = useMemo(() => filtersFor(canFilter, own, shelf), [canFilter, own, shelf]);
  const request = useMemo(
    () => buildRequest(filters, { contentRating, smallModelConfig }),
    [filters, contentRating, smallModelConfig]
  );
  const available = !filters.community || hasCommunity();

  useEffect(() => {
    if (available) ensure(request);
  }, [available, request]);
  useEffect(() => void followRules(), []);

  const { mode, autoTranslateZh, strictAntiFakeFurry, styleStandard, localBaseUrl, localModel, openRouterSmallModel } = smallModelConfig;
  const checkKey = JSON.stringify([mode, autoTranslateZh, strictAntiFakeFurry, styleStandard, localBaseUrl, localModel, openRouterSmallModel, apiKey]);
  useEffect(() => void checkPages(checkKey), [pages, checkKey]);

  const sorted = useMemo(
    () => sortOut(pages, asked ?? request, { audits, config: smallModelConfig, blocked: blockedAuthors, modelAnswers }),
    [pages, asked, request, audits, smallModelConfig, blockedAuthors, modelAnswers]
  );
  return { filters, request, sorted, available };
}

export function DiscoverMain() {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const sideHidden = useStore((s) => s.sideHidden);
  const alone = !wide || sideHidden;
  const canFilter = useFeature("discover.filters");
  const canPaste = useFeature("discover.url");
  const { filters, request, sorted, available } = useResults();
  const shelf = useDiscover((s) => s.shelf);
  const loading = useDiscover((s) => s.loading);
  const failed = useDiscover((s) => s.failed);
  const stale = useDiscover((s) => s.stale);
  const answer = useDiscover((s) => s.answer);
  const checking = useDiscover((s) => s.checking > 0);
  const first = useDiscover((s) => s.pages[0]?.number ?? 1);
  const [sheet, setSheet] = useState<"filters" | "link" | null>(null);
  const [card, setCard] = useState<DiscoverCardItem | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  useRetryOnline();

  // As it was left. Later, a new answer begins at its beginning, with the search still in sight.
  const shownKey = useRef<string | undefined>(undefined);
  const beginning = `${request.key} ${first}`;
  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area || !results.current || !bar.current) return;
    if (shownKey.current === undefined) area.scrollTop = place.top;
    else if (shownKey.current !== beginning) {
      area.scrollTop = Math.min(area.scrollTop, results.current.offsetTop - bar.current.offsetHeight);
    }
    shownKey.current = beginning;
  }, [beginning]);

  const count = countFilters(filters);
  const random = filters.sort === "random";
  const empty = !sorted.shown.length;
  const tabs = canFilter
    ? genres().map(({ value, label }) => ({ id: value, label }))
    : shelves().filter(({ id }) => id !== "community" || hasCommunity());
  const tab = canFilter ? filters.genre : shelf;

  const line = available && (
    <div className="discover-line">
      <p className="discover-count" role="status">
        {loading === "search" ? t("正在找…", "Looking…")
          : answer && !empty ? cardCount(answer.total || sorted.shown.length) : ""}
        {checking && !loading && t("，名称还在翻译", ", still translating names")}
      </p>
      {canFilter && <SortButton sort={filters.sort} />}
      <IconButton
        size="small"
        label={random ? t("换一批", "Show others") : t("刷新", "Refresh")}
        disabled={loading !== null}
        onClick={refresh}
      >
        {random ? <Dices /> : <RefreshCw />}
      </IconButton>
    </div>
  );

  const body = !available ? <NoCommunity />
    : failed?.at === "search" && empty ? <Failure text={failed.text} />
    : loading === "search" && (empty || !answer) ? <Placeholders count={12} />
    : answer && (
      <>
        {failed?.at === "search" && (
          <Note tone="warn" action={<Button size="small" onClick={refresh}>{t("再试", "Retry")}</Button>}>
            {t(`没能刷新，下面是刚才的结果。${failed.text}`, `Could not refresh. These are the cards from before. ${failed.text}`)}
          </Note>
        )}
        <SilentSources />
        {first > 1 && (
          <div className="discover-from">
            <span className="field-help">{t(`从第 ${first} 页开始`, `Starting at page ${first}`)}</span>
            <Button kind="plain" size="small" onClick={() => jumpTo(1)}>{t("回到第一页", "Back to page 1")}</Button>
          </div>
        )}
        {empty ? <Nothing filters={filters} sorted={sorted} /> : (
          <Shelf items={sorted.shown} stale={stale} label={t("卡片", "Cards")} onOpen={(item) => {
            setCard(item);
            setCardOpen(true);
          }} />
        )}
        {loading === "more" && <Placeholders count={4} />}
        {!stale && <Foot sorted={sorted} scroller={scroller} />}
      </>
    );

  return (
    <div className="stage-scroll discover" ref={scroller} onScroll={(e) => (place.top = e.currentTarget.scrollTop)}>
      <div className="page page-wide discover-page">
        {alone && (
          <PageHead title={t("工坊", "Workshop")} word="ARCHIVE" turned={1} figure={answer?.total}>
            {canPaste && <IconButton label={t("从链接导入", "Import from a link")} onClick={() => setSheet("link")}><Link2 /></IconButton>}
          </PageHead>
        )}
        <div className="discover-bar" ref={bar}>
          <Search />
          {canFilter && alone && (
            <IconButton
              label={count ? t(`筛选，已用 ${count} 项`, `Filters, ${count} in use`) : t("筛选", "Filters")}
              className="discover-filter-button"
              pressed={count > 0}
              onClick={() => setSheet("filters")}
            >
              <SlidersHorizontal />
            </IconButton>
          )}
          {!alone && line}
        </div>
        <div ref={results} className="discover-results">
          {alone && (
            <Tabs
              label={canFilter ? t("题材", "Genre") : t("书架", "Shelves")}
              value={tab}
              tabs={tabs}
              onChange={(id) => (canFilter ? setFilters({ genre: id }) : setShelf(id as typeof shelf))}
            />
          )}
          <Panel id={alone ? tab : undefined}>
            {canFilter && <ActiveFilters />}
            {alone && line}
            {body}
          </Panel>
        </div>
      </div>

      {card && <CardSheet item={card} open={cardOpen} onClose={() => setCardOpen(false)} />}
      <Sheet
        open={sheet === "filters"}
        onClose={() => setSheet(null)}
        title={t("筛选", "Filters")}
        side={wide}
        footer={<Button kind="primary" wide busy={loading === "search"} onClick={() => setSheet(null)}>
          {loading === "search" || !answer ? t("看结果", "Show cards") : t(`看这 ${cardCount(answer.total)}`, `Show ${cardCount(answer.total)}`)}
        </Button>}
      >
        <Filters genre={false} />
        <Sources />
      </Sheet>
      <Sheet open={sheet === "link"} onClose={() => setSheet(null)} title={t("从链接导入", "Import from a link")} size="small">
        <LinkImport />
      </Sheet>
    </div>
  );
}

/** The panel of the tabs, where there are tabs. */
function Panel({ id, children }: { id?: string; children: React.ReactNode }) {
  return id === undefined ? <div>{children}</div> : <TabPanel id={id}>{children}</TabPanel>;
}

function SortButton({ sort }: { sort: Choice["sort"] }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const options = sorts();
  return (
    <>
      <button ref={ref} type="button" className="discover-sort" aria-haspopup="menu" aria-expanded={open}
        aria-label={t(`排序：${options.find((o) => o.value === sort)?.label}`, `Sorted by: ${options.find((o) => o.value === sort)?.label}`)}
        onClick={() => setOpen(!open)}>
        <span>{options.find((o) => o.value === sort)?.label}</span><ChevronDown aria-hidden />
      </button>
      <Menu open={open} onClose={() => setOpen(false)} anchor={ref} title={t("排序", "Sort by")}
        items={options.map(({ value, label }) => ({ label, checked: value === sort, onSelect: () => setFilters({ sort: value }) }))} />
    </>
  );
}
