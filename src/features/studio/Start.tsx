import { useMemo, useState } from "react";
import { ArrowLeft, FileDown } from "lucide-react";
import { isSealedCard } from "../../engine/card-crypto";
import { useFeature } from "../../modes/features";
import { closeDetail, openStudio, WIDE } from "../../state/navigation";
import { useStore } from "../../state/store";
import type { CardKind } from "../../types/models";
import { Avatar, Button, Field, FileButton, IconButton, IMPORT_TYPES, Segmented, TextInput, useFieldId, useMedia, useUiLanguage } from "../../ui";
import { importCards, startCard } from "./actions";
import { exampleFor } from "./examples";
import { isUnfinished } from "./text";

/** No card is open: begin with a name, or go on with what is there. */
export function Start() {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const all = useFeature("studio.edit");
  const cards = useStore((s) => s.cards);
  const drafts = useMemo(() => cards.filter((card) => !isSealedCard(card) && isUnfinished(card)).slice(0, 4), [cards]);
  const [kind, setKind] = useState<CardKind>("character");
  const [name, setName] = useState("");
  const id = useFieldId();
  const world = all && kind === "world";

  return (
    <div className="studio scroll">
      {!wide && (
        <header className="page-bar">
          <IconButton label={t("返回", "Back")} onClick={closeDetail}><ArrowLeft /></IconButton>
        </header>
      )}
      <form
        className="studio-start"
        onSubmit={(e) => {
          e.preventDefault();
          void startCard(world ? "world" : "character", name);
        }}
      >
        <h1 className="studio-start-title">{world ? t("造一个世界", "Make a world") : t("写一个角色", "Write a character")}</h1>
        <p className="studio-start-text">
          {world
            ? t("一个地方和它的规矩。几个角色可以一起住进去。", "A place and its rules. Several characters can live in it together.")
            : t("名字、几句介绍、故事的第一段。这些就够开始玩了。", "A name, a few lines about them, the first paragraph of the story. That is enough to play.")}
        </p>
        {all && (
          <Segmented label={t("写什么", "What to write")} value={kind} onChange={setKind}
            options={[{ value: "character", label: t("角色", "Character") }, { value: "world", label: t("世界", "World") }]} />
        )}
        <Field label={t("名字", "Name")} htmlFor={id}>
          <div className="studio-start-name">
            <TextInput id={id} value={name} onChange={setName} enterKeyHint="go" placeholder={exampleFor({ cardKind: world ? "world" : "character" }).name} />
            <Button kind="primary" type="submit" disabled={!name.trim()}>{t("开始写", "Start writing")}</Button>
          </div>
        </Field>
        <div className="studio-start-other">
          <FileButton kind="plain" icon={<FileDown />} accept={IMPORT_TYPES} multiple onFiles={(files) => void importCards(files)}>
            {t("导入角色卡文件", "Import a card file")}
          </FileButton>
        </div>
        {drafts.length > 0 && (
          <div className="studio-recent">
            <h2 className="field-label">{t("还没写完的", "Not finished yet")}</h2>
            <div className="studio-recent-cards">
              {drafts.map((card) => (
                <button key={card.id} type="button" className="studio-recent-card" onClick={() => void openStudio(card.id)}>
                  <Avatar card={card} size={96} />
                  <span>{card.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
