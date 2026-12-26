import { useEffect, useState } from "react";
import { Search as SearchIcon, X } from "lucide-react";
import { useUiLanguage } from "../../ui";
import { setFilters, useDiscover } from "./store";

/** Searches on Enter: every search goes out to all the sites. */
export function Search() {
  const { t } = useUiLanguage();
  const query = useDiscover((s) => s.filters.query);
  const community = useDiscover((s) => s.filters.community);
  const [text, setText] = useState(query);
  useEffect(() => setText(query), [query]);
  return (
    <form
      role="search"
      className="discover-search"
      onSubmit={(e) => {
        e.preventDefault();
        setFilters({ query: text.trim() });
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <button type="submit" className="discover-search-go" aria-label={t("搜索", "Search")}><SearchIcon /></button>
      <input
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        className="input"
        aria-label={t("搜索工坊", "Search the workshop")}
        placeholder={community ? t("卡名、作者或标签", "Name, author or tag") : t("狼、骑士、雨夜侦探…", "Wolf, knight, detective…")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text && (
        <button
          type="button"
          className="discover-search-clear"
          aria-label={t("清空", "Clear")}
          onClick={() => {
            setText("");
            if (query) setFilters({ query: "" });
          }}
        >
          <X />
        </button>
      )}
    </form>
  );
}
