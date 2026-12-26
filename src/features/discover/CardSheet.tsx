import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Check, Ellipsis, Flag, RotateCw } from "lucide-react";
import { cardTeaser, plainText } from "../../engine/card-text";
import { COMMUNITY_WORKSHOP_SOURCE } from "../../engine/community-workshop";
import { downloadDiscoverCardBinary, isCloudWorkshopConfigured, reportWorkshopCard, reportWorkshopCards } from "../../engine/platform-http";
import { updateSettings } from "../../state/data";
import { startSession } from "../../state/sessions";
import { selectSettings } from "../../state/selectors";
import { errorText, notify, useStore } from "../../state/store";
import type { CharacterCard, DiscoverCardItem } from "../../types/models";
import { Button, confirm, Disclosure, MenuButton, Note, Section, Sheet, useUiLanguage } from "../../ui";
import { isForeign, ownedCount, useNames, useOwned } from "./cards";
import { Cover } from "./Cover";
import { Checks, Facts } from "./Facts";
import { keyOf } from "./results";
import { importCard, refresh, reveal, setFilters, setShelf, summarize, useDiscover, watchImport } from "./store";

/** Cards of the cloud workshop carry their picture inside. */
function useCloudCover(item: DiscoverCardItem): string | undefined {
  const [cover, setCover] = useState<string>();
  const wanted = item.source === COMMUNITY_WORKSHOP_SOURCE && !item.coverUrl && isCloudWorkshopConfigured();
  useEffect(() => {
    if (!wanted) return;
    let made: string | undefined;
    let gone = false;
    downloadDiscoverCardBinary(item).then(({ coverBlob }) => {
      if (coverBlob && !gone) setCover((made = URL.createObjectURL(coverBlob)));
    }, (err: unknown) => console.warn("No cover:", errorText(err)));
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
      setCover(undefined);
    };
  }, [item, wanted]);
  return cover;
}

/** Long text shows its beginning first. */
function Folded({ children, className }: { children: string; className: string }) {
  const { t } = useUiLanguage();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  // The window opens after its content is there, so the size comes later.
  useEffect(() => {
    const text = ref.current;
    if (!text || open) return;
    const watch = new ResizeObserver(() => setLong(text.scrollHeight > text.clientHeight + 8));
    watch.observe(text);
    return () => watch.disconnect();
  }, [children, open]);
  return (
    <div className={open ? "discover-folded is-open" : "discover-folded"}>
      <p ref={ref} className={className}>{children}</p>
      {long && !open && (
        <button type="button" className="discover-more" onClick={() => setOpen(true)}>{t("展开全文", "Read all")}</button>
      )}
    </div>
  );
}

function useCardMenu(item: DiscoverCardItem, owned: boolean, close: () => void) {
  const { t } = useUiLanguage();
  const { blockedAuthors } = useStore(selectSettings);
  const block = async () => {
    const author = item.author.toLowerCase();
    if (!blockedAuthors.includes(author)) await updateSettings({ blockedAuthors: [...blockedAuthors, author] });
    close();
    notify(t(`不再显示「${item.author}」的卡。可以在设置的过滤里取消。`, `Cards by ${item.author} are hidden. You can undo this in the filter settings.`));
  };
  const report = async () => {
    const yes = await confirm({
      title: item.seriesMembers ? t("举报这个系列？", "Report this series?") : t("举报这张卡？", "Report this card?"),
      text: t("违规、盗用或标错分级的卡可以举报。举报多了会自动下架。", "For cards that break rules, are stolen or rated wrongly. Enough reports take a card down."),
      confirm: t("举报", "Report"),
    });
    if (!yes) return;
    try {
      const { hidden, duplicate } = item.seriesMembers
        ? await reportWorkshopCards(item.seriesMembers.map((member) => member.remoteId))
        : await reportWorkshopCard(item.remoteId);
      notify(hidden ? t("这张卡已经下架。", "The card was taken down.")
        : duplicate ? t("你已经举报过了。", "You reported this before.") : t("举报已收到。", "Your report was received."));
      if (hidden) {
        close();
        refresh();
      }
    } catch (err) {
      notify(t(`举报没有送达：${errorText(err)}`, `The report was not sent: ${errorText(err)}`));
    }
  };
  const canReport = item.source === COMMUNITY_WORKSHOP_SOURCE && isCloudWorkshopConfigured();
  return [
    owned && !item.seriesMembers && {
      label: t("再导入一份", "Import once more"),
      help: t("作者更新以后，取一份新的", "Gets the author's latest version"),
      icon: <RotateCw />,
      onSelect: () => void importCard(item, false),
    },
    canReport && { label: item.seriesMembers ? t("举报系列", "Report series") : t("举报", "Report"), icon: <Flag />, onSelect: () => void report() },
    { label: t("屏蔽这位作者", "Hide this author"), icon: <Ban />, onSelect: () => void block() },
  ];
}

/** Some sites cut the line after a number of letters. Where the text goes on in the same word, that word is left out. */
function wholeWords(line: string, text: string): string {
  const at = text.indexOf(line);
  if (at < 0 || !/\p{L}$/u.test(line) || !/^[a-z]/i.test(text.slice(at + line.length))) return line;
  return `${line.replace(/[\s,;:]+\S*$/, "")}…`;
}

/** One card, or a series: what one reads before taking it home. */
export function CardSheet({ item, open, onClose }: { item: DiscoverCardItem; open: boolean; onClose: () => void }) {
  const { t, language } = useUiLanguage();
  const key = keyOf(item);
  const names = useNames();
  const library = useOwned();
  const { discoverBlurCovers } = useStore(selectSettings);
  const revealed = useDiscover((s) => s.revealed.has(key));
  const summary = useDiscover((s) => s.summaries[key]);
  const summarizing = useDiscover((s) => s.summarizing === key);
  const cloudCover = useCloudCover(item);
  const parts = item.seriesMembers;
  const owned = ownedCount(item, library);
  const menu = useCardMenu(item, owned > 0, onClose);
  const name = names.nameOf(item);
  const you = t("你", "you");
  const about = plainText(item.description || item.tagline, item.name, you);
  const opening = plainText(item.firstMesPreview, item.name, you);
  // Only a line of its own: the description follows below.
  const own = item.tagline.trim() === item.description.trim() ? "" : item.tagline;
  const tagline = names.taglineOf({ ...item, tagline: own, description: "", firstMesPreview: "", tags: [] });

  useEffect(() => {
    watchImport(open ? key : null);
    return () => watchImport(null);
  }, [open, key]);

  const searchTag = (tag: string) => {
    onClose();
    setShelf("best");
    setFilters({ query: tag });
  };

  const text = (title: ReactNode, body: string, className: string, action?: ReactNode) => (
    <Section title={title} action={action}><Folded className={className}>{body}</Folded></Section>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="large"
      title={name}
      className="discover-sheet"
      footer={<Actions item={item} owned={owned} first={library.get(keyOf(parts?.[0] ?? item))} />}
    >
      <div className="discover-card">
        <p className="discover-card-name only-2077" aria-hidden>{name}</p>
        <Cover item={item} name={name} url={item.coverUrl || cloudCover} blurred={discoverBlurCovers && !revealed} onReveal={() => reveal(key)} />
        <div className="discover-card-page">
        <div className="discover-card-head">
          {name !== item.name && <p className="discover-original">{item.name}</p>}
          <div className="discover-by">
            <span>{item.author}</span>
            <MenuButton label={t("更多", "More")} icon={<Ellipsis />} size="small" items={menu} />
          </div>
          {tagline && <p className="discover-lead">{wholeWords(tagline, about)}</p>}
          <Facts item={item} />
        </div>
        <div className="discover-card-text">
          {parts && <Members item={item} library={library} />}
          {!parts && item.series && (
            <Note>
              {t(`这张卡属于一个 ${item.series.count} 张的系列，其余几张现在看不到，只能单独导入。`,
                `This card is one of a series of ${item.series.count}. The others are not available, so it comes alone.`)}
            </Note>
          )}
          {about && !parts && text(t("简介", "About"), about, "discover-about", isForeign(item) && language !== "en" && (
            <Button kind="plain" size="small" busy={summarizing} onClick={() => void summarize(item)}>
              {t("用中文概括", "Summarize")}
            </Button>
          ))}
          {summary && <p className="discover-summary">{summary}</p>}
          {opening && !parts && text(t("开场", "Opening"), opening, "discover-opening")}
          {item.tags.length > 0 && (
            <Section title={t("标签", "Tags")}>
              <ul className="discover-tags">
                {[...new Set(item.tags)].map((tag) => (
                  <li key={tag}><button type="button" onClick={() => searchTag(tag)}>{names.tagOf(tag)}</button></li>
                ))}
              </ul>
            </Section>
          )}
        </div>
        </div>
        <Checks item={item} />
      </div>
    </Sheet>
  );
}

/** The cards of a series, in the order they are read. */
function Members({ item, library }: { item: DiscoverCardItem; library: ReadonlyMap<string, CharacterCard> }) {
  const { t } = useUiLanguage();
  const members = item.seriesMembers ?? [];
  const missing = (item.series?.count ?? members.length) - members.length;
  return (
    <Section
      title={t(`这个系列有 ${members.length} 张`, `${members.length} cards in this series`)}
      about={<>
        {t("会按顺序整套导入，从第一张开始玩。", "They are imported together, in this order. Play starts with the first.")}
        {missing > 0 && t(`另有 ${missing} 张已下架。`, ` ${missing} more were taken down.`)}
      </>}
    >
      <ol className="discover-members">
        {members.map((member, i) => (
          <li key={keyOf(member)}>
            <Disclosure
              title={<>
                <span className="discover-member-number figure">{i + 1}</span>
                <span>{member.name}{member.tagline && <small>{cardTeaser(member, t("你", "you"))}</small>}</span>
              </>}
              meta={library.has(keyOf(member)) && <span className="discover-owned"><Check aria-hidden />{t("在卡库里", "In your library")}</span>}
            >
              {member.description && <p className="discover-about">{plainText(member.description, member.name, t("你", "you"))}</p>}
              {member.firstMesPreview && <p className="discover-opening">{plainText(member.firstMesPreview, member.name, t("你", "you"))}</p>}
            </Disclosure>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Actions({ item, owned, first }: { item: DiscoverCardItem; owned: number; first?: CharacterCard }) {
  const { t } = useUiLanguage();
  const key = keyOf(item);
  const running = useDiscover((s) => s.imports[key]);
  const failure = useDiscover((s) => s.importFailures[key]);
  const total = item.seriesMembers?.length ?? 1;
  const all = owned >= total;
  const progress = running && running.total > 1 ? `${running.done}/${running.total}` : "";
  return (
    <>
      {running && running.total > 1 && (
        <progress className="discover-progress" max={running.total} value={running.done}
          aria-label={t("导入进度", "Import progress")} />
      )}
      {failure && !running && <p className="discover-failure" role="alert">{failure}</p>}
      {all && first && !running ? (
        <>
          <span className="discover-owned"><Check aria-hidden />{t("在卡库里", "In your library")}</span>
          <Button kind="primary" onClick={() => void startSession(first)}>{t("开始玩", "Play")}</Button>
        </>
      ) : (
        <>
          <Button busy={running && !running.play} disabled={Boolean(running)} onClick={() => void importCard(item, false)}>
            {running && !running.play ? t(`正在导入 ${progress}`, `Importing ${progress}`)
              : total > 1 ? t(owned ? `导入其余 ${total - owned} 张` : "整套加入卡库", owned ? `Import the other ${total - owned}` : "Add all")
              : t("加入卡库", "Add to library")}
          </Button>
          <Button kind="primary" busy={running?.play} disabled={Boolean(running)} onClick={() => void importCard(item, true)}>
            {running?.play ? t(`正在导入 ${progress}`, `Importing ${progress}`)
              : total > 1 ? t("整套导入并开玩", "Add all and play") : t("导入并开玩", "Add and play")}
          </Button>
        </>
      )}
    </>
  );
}
