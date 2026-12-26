import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, MoreHorizontal, Play, Trash2, Undo2, WandSparkles } from "lucide-react";
import { useFeature, useMode } from "../../modes/features";
import { closeDetail, useBackLayer, WIDE } from "../../state/navigation";
import { derive, useStore } from "../../state/store";
import type { CharacterCard, LorebookEntry } from "../../types/models";
import { Button, cx, IconButton, MenuButton, useMedia, useUiLanguage } from "../../ui";
import { move } from "../../ui/transition";
import { askToDelete, play } from "./actions";
import { finishTyping } from "./edits";
import { Hero } from "./Hero";
import { Lore } from "./Lore";
import { Notes } from "./Notes";
import { Opening } from "./Opening";
import { goTo, partsIn, places, type Part } from "./parts";
import { Polish } from "./Polish";
import { Publish } from "./Publish";
import { Rules } from "./Rules";
import { SaveState } from "./SaveState";
import { ShortForm } from "./ShortForm";
import { Stories } from "./Stories";
import { number, weightOf } from "./text";
import { undoable, undoPolish } from "./undo";
import { Who } from "./Who";

const selectOwnEntries = derive([(s) => s.lorebooks, (s) => s.studioCardId], (all, id): LorebookEntry[] =>
  all.filter((e) => e.cardId === id).sort((a, b) => b.order - a.order)
);

export function Editor({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const mode = useMode();
  const all = useFeature("studio.edit");
  const polish = useFeature("studio.polish");
  const entries = useStore(selectOwnEntries);
  const parts = partsIn(mode);
  const asked = places.use()[card.id] ?? null;
  // A phone starts with the overview. A wide screen has it beside the page.
  const part = all ? (parts.some((p) => p.id === asked) ? asked : wide ? "who" : null) : null;
  const at = parts.findIndex((p) => p.id === part);
  const info = parts[at];
  const next = parts[at + 1];
  const [polishing, setPolishing] = useState(false);
  const undo = undoable.use()[card.id];
  const scroll = useRef<HTMLDivElement>(null);

  const go = (to: Part | null) => {
    const change = () => goTo(card.id, to);
    if (wide) change();
    else void move(to ? "open" : "close", change, Boolean(to));
  };
  useBackLayer(!wide && part !== null, () => go(null));
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [part]);

  const openPolish = async () => {
    if (await finishTyping()) setPolishing(true);
  };
  const playButton = (
    <Button kind="primary" icon={<Play />} word="PLAY" className="studio-play" onClick={() => void play(card.id)}>{t("开始玩", "Play")}</Button>
  );

  return (
    <div ref={scroll} className={cx("studio scroll", all ? "is-full" : "is-short")}>
      <header className="page-bar studio-bar">
        {!wide && (
          <IconButton label={part ? t("回到这张卡", "Back to the card") : t("返回", "Back")} onClick={() => (part ? go(null) : closeDetail())}>
            <ArrowLeft />
          </IconButton>
        )}
        <div className="studio-bar-title">
          {(wide || info) && <span className="studio-bar-name">{wide ? card.name || t("没有名字", "No name") : info.name(card)}</span>}
          <SaveState />
        </div>
        {wide && polish && <Button icon={<WandSparkles />} onClick={() => void openPolish()}>{t("润色", "Polish")}</Button>}
        <MenuButton
          label={t("更多", "More")}
          icon={<MoreHorizontal />}
          items={[
            !wide && polish && { label: t("让 AI 润色", "Polish with AI"), icon: <WandSparkles />, onSelect: () => void openPolish() },
            undo && { label: t("撤销润色", "Undo the polish"), icon: <Undo2 />, help: undo.about, onSelect: () => void undoPolish(card.id) },
            { label: t("删除这张卡", "Delete this card"), icon: <Trash2 />, danger: true, onSelect: () => void askToDelete(card) },
          ]}
        />
        {wide && playButton}
      </header>

      {!all ? (
        <div className="studio-body"><div className="studio-page"><ShortForm card={card} entries={entries} /></div></div>
      ) : (
        <div className="studio-body">
          {wide && <Contents card={card} entries={entries} part={part} go={go} />}
          {part === null ? (
            <div className="studio-page"><Overview card={card} entries={entries} go={go} /></div>
          ) : (
            <article className="studio-page studio-part" key={part} data-part={part}>
              {part === "who" && wide ? <Hero card={card} /> : (
                <header className="studio-part-head">
                  {wide && <h2 className="studio-part-title">{info.name(card)}</h2>}
                  {info.about && <p className="page-about">{info.about()}</p>}
                </header>
              )}
              {part === "who" && <Who card={card} />}
              {part === "opening" && <Opening card={card} />}
              {part === "stories" && <Stories card={card} />}
              {part === "lore" && <Lore card={card} entries={entries} />}
              {part === "rules" && <Rules card={card} />}
              {part === "notes" && <Notes card={card} />}
              {part === "publish" && <Publish card={card} entries={entries} go={go} />}
              {wide && next && (
                <Button kind="plain" className="studio-next" onClick={() => go(next.id)}>
                  {t(`接着写：${next.name(card)}`, `Next: ${next.name(card)}`)}<ArrowRight aria-hidden />
                </Button>
              )}
            </article>
          )}
        </div>
      )}

      {!wide && (
        <footer className="studio-foot">
          {part && next && (
            <Button className="studio-step" onClick={() => go(next.id)}>
              <span>{next.name(card)}</span><ArrowRight aria-hidden />
            </Button>
          )}
          {playButton}
        </footer>
      )}
      {polish && <Polish card={card} open={polishing} onClose={() => setPolishing(false)} />}
    </div>
  );
}

interface PartsProps {
  card: CharacterCard;
  entries: LorebookEntry[];
  go: (part: Part) => void;
}

function Weight({ card, entries }: Pick<PartsProps, "card" | "entries">) {
  const { t } = useUiLanguage();
  const { letters, tokens } = useMemo(() => weightOf(card, entries), [card, entries]);
  if (!letters) return null;
  return (
    <p className="studio-weight">
      <span>{t(`共 ${number(letters)} 字`, `${number(letters)} characters`)}</span>
      <span>{t(`约 ${number(tokens)} token`, `about ${number(tokens)} tokens`)}</span>
    </p>
  );
}

/** The parts of a card beside its page. */
function Contents({ card, entries, part, go }: PartsProps & { part: Part | null }) {
  const { t } = useUiLanguage();
  const mode = useMode();
  return (
    <nav className="studio-contents" aria-label={t("这张卡的各部分", "Parts of this card")}>
      {partsIn(mode).map((p) => (
        <button key={p.id} type="button" className="studio-contents-item" aria-current={p.id === part ? "page" : undefined} onClick={() => go(p.id)}>
          <span>{p.name(card)}</span>
          {Boolean(p.count?.(card, entries)) && <span className="row-meta">{p.count!(card, entries)}</span>}
        </button>
      ))}
      <Weight card={card} entries={entries} />
    </nav>
  );
}

/** What a phone shows first: the face of the card, and its parts with what is in them. */
function Overview({ card, entries, go }: PartsProps) {
  const { t } = useUiLanguage();
  const mode = useMode();
  return (
    <>
      <Hero card={card} />
      <ul className="list studio-parts">
        {partsIn(mode).map((p) => {
          const text = p.id === "publish" ? t("存成文件，或发到工坊", "Save as a file, or put it in the workshop") : p.text(card, entries);
          return (
            <li key={p.id} className="row">
              <button type="button" className="row-main" onClick={() => go(p.id)}>
                <span className="row-text">
                  <span className="row-title">{p.name(card)}</span>
                  <span className={cx("row-sub", !text && "is-empty")}>{text || t("还没写", "Nothing yet")}</span>
                </span>
                {Boolean(p.count?.(card, entries)) && <span className="row-meta">{p.count!(card, entries)}</span>}
                <ChevronRight className="studio-chevron" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <Weight card={card} entries={entries} />
    </>
  );
}
