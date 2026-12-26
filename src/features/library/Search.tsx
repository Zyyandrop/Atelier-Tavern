import { useMemo, type ReactElement, type RefObject } from "react";
import { Search as Glass, X } from "lucide-react";
import { useFeature } from "../../modes/features";
import { useBackLayer } from "../../state/navigation";
import { selectCardMap } from "../../state/selectors";
import { useStore } from "../../state/store";
import { IconButton, List, TextInput, useUiLanguage } from "../../ui";
import { ChatRow } from "./ChatRow";
import { useChatRows } from "./Chats";
import { Tiles } from "./Cards";
import { focusFirst } from "./keys";
import { search, selectChats, selectFacets, selectShelf, type Filter } from "./shelf";
import { closeSearch, setList, useList } from "./view";

/** Takes the place of the head while one searches. */
export function SearchHead({ list }: { list: RefObject<HTMLElement | null> }) {
  const { t } = useUiLanguage();
  const query = useList("query");
  useBackLayer(true, closeSearch);
  return (
    <header className="page-head search-head">
      <Glass className="search-glass" aria-hidden />
      <TextInput
        type="search"
        enterKeyHint="search"
        autoFocus
        className="search-field"
        aria-label={t("搜索对话和角色", "Search chats and characters")}
        placeholder={t("名字、剧情、标签…", "Name, story, tag…")}
        value={query}
        onChange={(next) => setList({ query: next })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            focusFirst(list.current);
          } else if (e.key === "Enter") {
            // On a phone this puts the keyboard away and shows what was found.
            e.currentTarget.blur();
          }
        }}
      />
      <IconButton label={t("结束搜索", "Close the search")} onClick={closeSearch}><X /></IconButton>
    </header>
  );
}

/** Words to tap instead of typing: kinds, series and tags. */
function Facets({ asked }: { asked: boolean }) {
  const { t } = useUiLanguage();
  const filter = useList("filter");
  const facets = useStore(selectFacets);
  const chip = (label: string, part: Filter) => {
    const [[key, value]] = Object.entries(part) as [[keyof Filter, string]];
    const on = filter[key] === value;
    return (
      <button
        key={`${key}-${value}`}
        type="button"
        className="facet"
        aria-pressed={on}
        onClick={() => {
          const { [key]: _old, ...rest } = filter;
          setList({ filter: on ? rest : { ...rest, ...part } });
        }}
      >
        {label}
      </button>
    );
  };
  const rows = [
    { name: t("种类", "Kind"), chips: facets.kinds ? [chip(t("角色", "Characters"), { kind: "character" }), chip(t("世界", "Worlds"), { kind: "world" })] : [] },
    { name: t("系列", "Series"), chips: facets.series.map((name) => chip(name, { series: name })) },
    { name: t("标签", "Tags"), chips: facets.tags.map((name) => chip(name, { tag: name })) },
  ].filter((row) => row.chips.length);
  if (!rows.length) return null;
  // With results below there is one line for them, the chosen ones first.
  if (asked) {
    const chips = rows.flatMap((row) => row.chips);
    const isOn = (item: ReactElement<{ "aria-pressed": boolean }>) => item.props["aria-pressed"];
    return <div className="facets is-strip">{[...chips.filter(isOn), ...chips.filter((item) => !isOn(item))]}</div>;
  }
  return (
    <div className="facets">
      {rows.map((row) => (
        <div key={row.name} className="facet-row" role="group" aria-label={row.name}>
          <span className="facet-name">{row.name}</span>
          <span className="facet-chips">{row.chips}</span>
        </div>
      ))}
    </div>
  );
}

export function SearchResults() {
  const { t } = useUiLanguage();
  const query = useList("query");
  const filter = useList("filter");
  const cardsFirst = useList("view") === "cards";
  const chats = useStore(selectChats);
  const shelf = useStore(selectShelf);
  const cards = useStore(selectCardMap);
  const showFacets = useFeature("library.filters");
  const rows = useChatRows();
  const found = useMemo(() => search(query, filter, { chats, shelf, cards }), [query, filter, chats, shelf, cards]);
  const asked = Boolean(query.trim()) || Object.keys(filter).length > 0;
  const people = found.cards.filter((card) => card.cardKind !== "world");
  const worlds = found.cards.filter((card) => card.cardKind === "world");

  const chatPart = found.chats.length > 0 && (
    <section key="chats">
      <h2 className="library-heading">{t("对话", "Chats")}<span className="figure">{found.chats.length}</span></h2>
      <List className="chats">{found.chats.map((chat) => <ChatRow key={chat.id} {...rows.props(chat)} />)}</List>
    </section>
  );
  const cardPart = [
    people.length > 0 && (
      <section key="people">
        <h2 className="library-heading">{t("角色", "Characters")}<span className="figure">{people.length}</span></h2>
        <Tiles tiles={people.map((card) => [card])} />
      </section>
    ),
    worlds.length > 0 && (
      <section key="worlds">
        <h2 className="library-heading">{t("世界", "Worlds")}<span className="figure">{worlds.length}</span></h2>
        <Tiles tiles={worlds.map((card) => [card])} className="is-worlds" />
      </section>
    ),
  ];
  return (
    <div className="search-results">
      {showFacets && <Facets asked={asked} />}
      {!asked && !showFacets && <p className="search-hint">{t("输入角色的名字，或者故事里的一句话。", "Type a name, or a few words from a story.")}</p>}
      {asked && !found.chats.length && !found.cards.length && (
        <p className="search-hint" role="status">
          {t("没有找到。换个词试试，或者去掉一个条件。", "Nothing found. Try another word, or take a condition away.")}
        </p>
      )}
      {asked && (cardsFirst ? [cardPart, chatPart] : [chatPart, cardPart])}
    </div>
  );
}
