import { memo } from "react";
import { BookUser, Lock } from "lucide-react";
import { isSealedCard } from "../../engine/card-crypto";
import { cardLine } from "../../engine/card-text";
import { useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Empty, cx, useUiLanguage } from "../../ui";
import { Offers } from "./FirstUse";
import { Picture } from "./Picture";
import { selectTiles } from "./shelf";
import { setList } from "./view";

/** A card as a picture with its name. A world lies on its side: a place, not a person. */
export const CardTile = memo(function CardTile({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const open = () => setList({ cardId: card.id });
  const world = card.cardKind === "world";
  const line = cardLine(card, t("你", "you"));
  return (
    <li className={cx("tile", world && "is-world")}>
      <button
        type="button"
        className="card-tile"
        data-stop=""
        tabIndex={-1}
        onClick={open}
        onContextMenu={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <span className="card-cover">
          <Picture card={card} />
          {isSealedCard(card) && (
            <span className="card-lock" title={t("作者保护卡", "Protected card")}><Lock aria-label={t("作者保护卡", "Protected card")} /></span>
          )}
        </span>
        <span className="tile-name">{card.name}</span>
        {line && <span className="tile-line">{line}</span>}
      </button>
    </li>
  );
});

/** A series as a stack of pictures. */
const SeriesTile = memo(function SeriesTile({ cards }: { cards: CharacterCard[] }) {
  const { t } = useUiLanguage();
  const name = cards[0].seriesName ?? "";
  return (
    <li className="tile is-series">
      <button type="button" className="card-tile" data-stop="" tabIndex={-1} onClick={() => setList({ series: name })}>
        <span className="card-cover">
          {cards.slice(1, 3).map((card) => <span key={card.id} className="stack-back"><Picture card={card} /></span>)}
          <Picture card={cards[0]} />
        </span>
        <span className="tile-name">{name}</span>
        <span className="tile-line">{t(`系列，${cards.length} 张`, `Series of ${cards.length}`)}</span>
      </button>
    </li>
  );
});

export function Tiles({ tiles, className }: { tiles: readonly CharacterCard[][]; className?: string }) {
  return (
    <ul className={cx("tiles", className)}>
      {tiles.map((cards) =>
        cards.length > 1
          ? <SeriesTile key={`series-${cards[0].seriesName}`} cards={cards} />
          : <CardTile key={cards[0].id} card={cards[0]} />
      )}
    </ul>
  );
}

export function Cards() {
  const { t } = useUiLanguage();
  const { people, worlds } = useStore(selectTiles);
  if (!people.length && !worlds.length) {
    return (
      <Empty
        icon={<BookUser />}
        title={t("还没有角色", "No characters yet")}
        text={t("挑一位、带一位进来，或者自己写。", "Pick one, bring one, or write your own.")}
      >
        <Offers />
      </Empty>
    );
  }
  return (
    <>
      {people.length > 0 && <Tiles tiles={people} />}
      {worlds.length > 0 && (
        <section className="worlds">
          {people.length > 0 && <h2 className="library-heading">{t("世界", "Worlds")}</h2>}
          <Tiles tiles={worlds} className="is-worlds" />
        </section>
      )}
    </>
  );
}
