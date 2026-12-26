import { memo } from "react";
import { Check } from "lucide-react";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { DiscoverCardItem } from "../../types/models";
import { cx, useUiLanguage } from "../../ui";
import { ownedCount, useNames, useOwned } from "./cards";
import { Cover } from "./Cover";
import { keyOf } from "./results";
import { reveal, useDiscover, type Import } from "./store";
import { amount, openingLength, sourceName } from "./words";

/** The cards, cover beside cover. */
export function Shelf({ items, stale, label, onOpen }: {
  items: readonly DiscoverCardItem[];
  stale: boolean;
  label: string;
  onOpen: (item: DiscoverCardItem) => void;
}) {
  const names = useNames();
  const owned = useOwned();
  const { discoverBlurCovers } = useStore(selectSettings);
  const revealed = useDiscover((s) => s.revealed);
  const imports = useDiscover((s) => s.imports);
  return (
    <ul className={cx("discover-shelf", stale && "is-stale")} aria-label={label} aria-busy={stale}>
      {items.map((item, i) => {
        const key = keyOf(item);
        return (
          <Tile
            key={key}
            number={i + 1}
            item={item}
            name={names.nameOf(item)}
            tagline={names.taglineOf(item)}
            blurred={discoverBlurCovers && !revealed.has(key)}
            owned={ownedCount(item, owned)}
            running={imports[key]}
            onOpen={onOpen}
          />
        );
      })}
    </ul>
  );
}

const Tile = memo(function Tile({ number, item, name, tagline, blurred, owned, running, onOpen }: {
  number: number;
  item: DiscoverCardItem;
  name: string;
  tagline: string;
  blurred: boolean;
  owned: number;
  running?: Import;
  onOpen: (item: DiscoverCardItem) => void;
}) {
  const { t } = useUiLanguage();
  const parts = item.seriesMembers?.length ?? 1;
  const facts = [
    parts > 1 && t(`系列，${parts} 张`, `Series of ${parts}`),
    item.safetyReport?.nsfwFlag && "18+",
    parts === 1 && item.firstMesLength > 0 && t(`开场 ${openingLength(item)}`, `Opening ${openingLength(item)}`),
    !item.firstMesLength && item.tokenCount > 0 && t(`设定 ${amount(item.tokenCount)}`, `Card ${amount(item.tokenCount)}`),
    item.hasLorebook && (item.lorebookCount
      ? t(`世界书 ${item.lorebookCount} 条`, `${item.lorebookCount} lore ${item.lorebookCount === 1 ? "entry" : "entries"}`)
      : t("有世界书", "Lorebook")),
  ];
  return (
    <li className="discover-tile">
      <Cover item={item} name={name} blurred={blurred} onReveal={() => reveal(keyOf(item))} />
      <div className="discover-tile-text">
        <p className="discover-number only-1999" aria-hidden>No. {String(number).padStart(3, "0")}</p>
        <h3 className="discover-name">
          <button type="button" className="discover-open" onClick={() => onOpen(item)}>{name}</button>
        </h3>
        <p className="discover-author">{item.author}<span className="discover-site only-1999" aria-hidden> · {sourceName(item.source)}</span></p>
        {tagline && <p className="discover-tagline">{tagline}</p>}
        <p className="discover-marks">
          {running ? (
            <span className="discover-owned">
              <span className="spinner" aria-hidden />
              {running.total > 1
                ? t(`正在导入 ${running.done}/${running.total}`, `Importing ${running.done}/${running.total}`)
                : t("正在导入", "Importing")}
            </span>
          ) : owned > 0 && (
            <span className="discover-owned">
              <Check aria-hidden />
              {owned === parts ? t("在卡库里", "In your library") : t(`卡库里有 ${owned} 张`, `${owned} in your library`)}
            </span>
          )}
          {facts.map((fact) => fact && <span key={fact}>{fact}</span>)}
        </p>
      </div>
    </li>
  );
});

/** Stands where covers will be, and takes the same room. */
export function Placeholders({ count }: { count: number }) {
  return (
    <ul className="discover-shelf discover-waiting" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="discover-tile">
          <span className="discover-cover"><span className="discover-cover-face" /></span>
          <div className="discover-tile-text"><span /><span /><span /></div>
        </li>
      ))}
    </ul>
  );
}
