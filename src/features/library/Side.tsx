import { useRef } from "react";
import { Search } from "lucide-react";
import { useStore } from "../../state/store";
import { IconButton, PageHead, cx, useUiLanguage } from "../../ui";
import { AddMenu } from "./AddMenu";
import { Cards } from "./Cards";
import { CardSheet, SeriesSheet } from "./CardSheet";
import { ChatMenu } from "./ChatMenu";
import { Chats } from "./Chats";
import { ExportSheet } from "./ExportSheet";
import { FirstUse } from "./FirstUse";
import { focusFirst, useArrowKeys } from "./keys";
import { SearchHead, SearchResults } from "./Search";
import { setList, useKeptScroll, useList, type View } from "./view";

/** The two questions of this place, "where was I?" and "who with?", as the title and its other half. */
function Views({ view }: { view: View }) {
  const { t } = useUiLanguage();
  const views: Array<[View, string]> = [["chats", t("对话", "Chats")], ["cards", t("角色", "Characters")]];
  return (
    <span role="tablist" aria-label={t("对话或角色", "Chats or characters")} className="views">
      {views.map(([id, name]) => (
        <button
          key={id}
          id={`tab-library-${id}`}
          type="button"
          role="tab"
          className="view-tab"
          aria-selected={view === id}
          aria-controls="library-panel"
          tabIndex={view === id ? 0 : -1}
          onClick={() => setList({ view: id })}
          onKeyDown={(e) => {
            const list = e.currentTarget.closest<HTMLElement>(".library");
            if (e.key === "ArrowDown") {
              e.preventDefault();
              focusFirst(list);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              const other = id === "chats" ? "cards" : "chats";
              setList({ view: other });
              list?.querySelector<HTMLElement>(`#tab-library-${other}`)?.focus();
            }
          }}
        >
          {name}
        </button>
      ))}
    </span>
  );
}

/** The list of the chat section, and the first page of the app on a phone. */
export function LibrarySide() {
  const { t } = useUiLanguage();
  const chats = useStore((s) => s.sessions.length);
  const cards = useStore((s) => s.cards.length);
  const [hasChats, hasCards] = [chats > 0, cards > 0];
  const chosen = useList("view");
  const searching = useList("searching");
  const query = useList("query");
  const view = chosen ?? (hasChats || !hasCards ? "chats" : "cards");
  const panel = searching ? "search" : view;
  const list = useKeptScroll(searching ? `search ${query}` : view);
  // The panel moves when another one takes its place, not when the whole page comes.
  const begun = useRef(panel);
  const turned = useRef(false);
  if (panel !== begun.current) turned.current = true;
  const keys = useArrowKeys(list);
  const bare = !hasChats && !hasCards;

  return (
    <div ref={list} className="library stage-scroll" data-view={bare ? "first" : panel} {...keys}>
      {searching ? <SearchHead list={list} /> : (
        <PageHead title={bare ? t("对话", "Chats") : <Views view={view} />} word={view === "chats" ? "CHATS" : "RESIDENTS"} turned={view === "chats" ? 2 : 0} figure={(view === "chats" ? chats : cards) || undefined}>
          {!bare && (
            <>
              <IconButton label={t("搜索", "Search")} onClick={() => setList({ searching: true })}><Search /></IconButton>
              <AddMenu view={view} />
            </>
          )}
        </PageHead>
      )}
      <div
        key={panel}
        id="library-panel"
        className={cx("library-panel", turned.current && "is-turned")}
        role={searching || bare ? undefined : "tabpanel"}
        aria-labelledby={searching || bare ? undefined : `tab-library-${view}`}
      >
        {bare ? <FirstUse /> : searching ? <SearchResults /> : view === "chats" ? <Chats /> : <Cards />}
      </div>
      <ChatMenu />
      <SeriesSheet />
      <CardSheet />
      <ExportSheet />
    </div>
  );
}
