import { useEffect, useRef, useState, type RefObject } from "react";
import { useFeature } from "../../modes/features";
import { Button, Disclosure, NumberInput, useUiLanguage } from "../../ui";
import { useNames } from "./cards";
import { keyOf, type Sorted } from "./results";
import { hasMore, jumpTo, loadMore, retry, totalPages, useDiscover } from "./store";

/** The end of the shelf. More cards come as one gets near it. */
export function Foot({ sorted, scroller }: { sorted: Sorted; scroller: RefObject<HTMLElement | null> }) {
  const { t } = useUiLanguage();
  const more = useDiscover(hasMore);
  const failed = useDiscover((s) => (s.failed?.at === "more" ? s.failed.text : null));
  const loading = useDiscover((s) => s.loading === "more");
  const pages = useDiscover((s) => s.pages);
  const total = useDiscover(totalPages);
  const checks = useFeature("discover.checks");
  const end = useRef<HTMLDivElement>(null);
  // Without anything new to see it would run through all pages by itself.
  const auto = more && !failed && sorted.shown.length > 0;

  useEffect(() => {
    if (!auto || loading || !end.current) return;
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), {
      root: scroller.current,
      rootMargin: "0px 0px 600px 0px",
    });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [auto, loading, pages, scroller]);

  return (
    <div className="discover-foot" ref={end}>
      {failed ? (
        <div className="discover-foot-line">
          <p className="field-help" role="alert">{failed}</p>
          <Button size="small" onClick={retry}>{t("再试", "Retry")}</Button>
        </div>
      ) : more && !loading ? (
        <Button onClick={loadMore}>{t("再看一页", "Show more")}</Button>
      ) : !more && sorted.shown.length > 0 && (
        <p className="field-help">{t("到底了，都在这里。", "That's all of them.")}</p>
      )}
      {checks && total > 1 && <Pages now={pages.at(-1)?.number ?? 1} total={total} />}
      {checks && <Refused sorted={sorted} />}
    </div>
  );
}

function Pages({ now, total }: { now: number; total: number }) {
  const { t } = useUiLanguage();
  const [page, setPage] = useState<number | null>(null);
  return (
    <form
      className="discover-pages"
      onSubmit={(e) => {
        e.preventDefault();
        const field = e.currentTarget.elements.namedItem("page") as HTMLInputElement;
        const wanted = Math.round(Number(field.value));
        if (wanted >= 1) jumpTo(Math.min(wanted, total));
        setPage(null);
      }}
    >
      <span className="figure">{t(`第 ${now} 页，共 ${total} 页`, `Page ${now} of ${total}`)}</span>
      <NumberInput name="page" value={page} onChange={setPage} min={1} max={total} allowEmpty aria-label={t("页码", "Page")} />
      <Button type="submit" size="small">{t("跳到", "Go")}</Button>
    </form>
  );
}

/** What was held back, and why. */
function Refused({ sorted }: { sorted: Sorted }) {
  const { t, language } = useUiLanguage();
  const { nameOf } = useNames();
  const count = sorted.refused.length + sorted.tooSlight;
  if (!count) return null;
  return (
    <Disclosure className="discover-refused" title={t(`挡下了 ${count} 张`, `${count} held back`)}>
      {sorted.tooSlight > 0 && (
        <p>{t(`${sorted.tooSlight} 张篇幅不够。`, `${sorted.tooSlight} shorter than you asked for.`)}</p>
      )}
      <ul>
        {sorted.refused.map(({ item, verdict }) => (
          <li key={keyOf(item)}>
            <span>{nameOf(item)}</span>
            <span className="field-help">
              {language === "en"
                ? `${verdict.verdict === "fake_kemonomimi" ? "Human with animal ears" : "Not beast people, or another style"}, ${verdict.score} / 100`
                : `${verdict.reasonZh}，${verdict.score} 分`}
            </span>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
