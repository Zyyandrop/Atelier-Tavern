import { useMemo, useState } from "react";
import { Check, Users } from "lucide-react";
import { closeDialog } from "../../state/navigation";
import { selectCardMap } from "../../state/selectors";
import { startGroup } from "../../state/sessions";
import { errorText, notify, useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, Empty, Field, Sheet, TextInput, useFieldId, useUiLanguage } from "../../ui";
import { Offers } from "./FirstUse";
import { Picture } from "./Picture";
import { search, selectShelf } from "./shelf";
import { NO_GROUP, setList, useList } from "./view";
import { joinNames } from "./words";

/** From this many cards on there is a field to find one. */
const MANY = 12;

function Choice({ card, place, onToggle }: { card: CharacterCard; place: number; onToggle: () => void }) {
  const chosen = place >= 0;
  return (
    <li className={card.cardKind === "world" ? "tile is-world" : "tile"}>
      <button type="button" className="card-tile" role="checkbox" aria-checked={chosen} aria-label={card.name} onClick={onToggle}>
        <span className="card-cover">
          <Picture card={card} />
          <span className="pick-mark figure" aria-hidden>
            {chosen && (card.cardKind === "world" ? <Check /> : place + 1)}
          </span>
        </span>
        <span className="tile-name">{card.name}</span>
      </button>
    </li>
  );
}

/** Puts a group chat together: who takes part, in which world, and its name. */
export function GroupDialog() {
  const { t } = useUiLanguage();
  const open = useStore((s) => s.dialog === "group");
  const { title, ids } = useList("group");
  const shelf = useStore(selectShelf);
  const cards = useStore(selectCardMap);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const nameId = useFieldId();

  const shown = useMemo(() => search(query, {}, { chats: [], shelf, cards }).cards, [query, shelf, cards]);
  const picked = ids.flatMap((id) => cards.get(id) ?? []);
  const members = picked.filter((card) => card.cardKind !== "world");
  const worlds = picked.filter((card) => card.cardKind === "world");
  const enough = picked.length >= 2;
  const autoTitle = joinNames([...members, ...worlds].slice(0, 3).map((card) => card.name));
  const opener = worlds[0] ?? members[0];

  const toggle = (id: string) =>
    setList(({ group }) => ({
      group: { ...group, ids: group.ids.includes(id) ? group.ids.filter((x) => x !== id) : [...group.ids, id] },
    }));
  const create = async () => {
    setBusy(true);
    try {
      await startGroup({
        title: title.trim() || autoTitle,
        memberCardIds: members.map((card) => card.id),
        worldCardIds: worlds.map((card) => card.id),
      });
      closeDialog();
      setList({ group: NO_GROUP });
      setQuery("");
    } catch (err) {
      notify(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const part = (kind: CharacterCard["cardKind"], heading: string, about: string, chosen: CharacterCard[]) => {
    const list = shown.filter((card) => (card.cardKind === "world") === (kind === "world"));
    if (!list.length) return null;
    return (
      <section className="group-part" role="group" aria-label={heading}>
        <h3 className="library-heading">{heading}<span className="library-heading-about">{about}</span></h3>
        <ul className={kind === "world" ? "tiles is-worlds" : "tiles"}>
          {list.map((card) => <Choice key={card.id} card={card} place={chosen.indexOf(card)} onToggle={() => toggle(card.id)} />)}
        </ul>
      </section>
    );
  };

  return (
    <Sheet
      open={open}
      onClose={closeDialog}
      title={t("开一个群聊", "Start a group chat")}
      className="group-sheet"
      footer={shelf.length >= 2 && (
        <>
          <p className="group-note" role="status">
            {!enough
              ? t(`再选 ${2 - picked.length} 位就能开始`, `Pick ${2 - picked.length} more to begin`)
              : t(`由「${opener.name}」开场`, `${opener.name} opens the story`)}
          </p>
          <Button kind="primary" icon={<Users />} disabled={!enough} busy={busy} onClick={() => void create()}>
            {t("开始群聊", "Start")}
          </Button>
        </>
      )}
    >
      {shelf.length < 2 ? (
        <Empty
          icon={<Users />}
          title={t("群聊至少要两张卡", "A group needs at least two cards")}
          text={t("先请几位角色进来吧。", "Invite a few characters first.")}
        >
          <Offers />
        </Empty>
      ) : (
        <>
          {shelf.length > MANY && (
            <TextInput
              type="search"
              className="group-search"
              aria-label={t("找角色", "Find a character")}
              placeholder={t("找角色：名字、系列、标签", "Find by name, series or tag")}
              value={query}
              onChange={setQuery}
            />
          )}
          {part("character", t("谁来参加", "Who takes part"), t("按你选的顺序轮流说话", "They speak in the order you pick them"), members)}
          {part("world", t("在哪个世界", "In which world"), t("可以不选", "Optional"), worlds)}
          {!shown.length && <p className="search-hint">{t("没有找到。", "Nothing found.")}</p>}
          <Field label={t("群聊的名字", "Name of the group")} htmlFor={nameId}>
            <TextInput
              id={nameId}
              value={title}
              maxLength={80}
              placeholder={autoTitle || t("不填就用角色的名字", "Names of the characters")}
              onChange={(next) => setList(({ group }) => ({ group: { ...group, title: next } }))}
            />
          </Field>
        </>
      )}
    </Sheet>
  );
}
