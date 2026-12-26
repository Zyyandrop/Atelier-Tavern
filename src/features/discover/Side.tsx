import { useFeature } from "../../modes/features";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { List, PageHead, Row, Section, useUiLanguage } from "../../ui";
import { Filters } from "./Filters";
import { LinkImport } from "./LinkImport";
import { hasCommunity } from "./request";
import { Sources } from "./Sources";
import { setShelf, useDiscover } from "./store";
import { ratings, shelves } from "./words";

/** Beside the shelf on a wide screen: everything one can ask for, or a few good shelves. */
export function DiscoverSide() {
  const { t } = useUiLanguage();
  const canFilter = useFeature("discover.filters");
  const canPaste = useFeature("discover.url");
  const found = useDiscover((s) => s.answer?.total);
  return (
    <div className="stage-scroll">
      <div className="side-pad">
        <PageHead title={t("工坊", "Workshop")} word="ARCHIVE" turned={1} figure={found} />
        {canFilter ? <Filters /> : <Shelves />}
        {canPaste && <Section title={t("从链接导入", "Import from a link")}><LinkImport /></Section>}
        {canFilter && <SourcesSection />}
      </div>
    </div>
  );
}

function SourcesSection() {
  const { t } = useUiLanguage();
  const known = useDiscover((s) => s.answer !== null);
  return known ? <Section title={t("各站点的卡", "Cards by site")}><Sources /></Section> : null;
}

function Shelves() {
  const { t } = useUiLanguage();
  const shelf = useDiscover((s) => s.shelf);
  const { contentRating } = useStore(selectSettings);
  const rating = ratings().find((r) => r.value === contentRating);
  return (
    <>
      <List className="discover-shelves" label={t("书架", "Shelves")}>
        {shelves().map(({ id, label, about }) => (id !== "community" || hasCommunity()) && (
          <Row key={id} title={label} text={about} current={id === shelf} onClick={() => setShelf(id)} />
        ))}
      </List>
      <p className="field-help discover-rating">{t("分级", "Rating")} {rating?.label}</p>
    </>
  );
}
