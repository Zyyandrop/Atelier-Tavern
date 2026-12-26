import { useMemo, useState } from "react";
import { ArrowRightLeft, FileDown, Lock, Plus, Search } from "lucide-react";
import { isSealedCard } from "../../engine/card-crypto";
import { cardLine } from "../../engine/card-text";
import { useFeature } from "../../modes/features";
import { openDialog, openStudio, WIDE } from "../../state/navigation";
import { useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Avatar, Button, Empty, FileButton, IMPORT_TYPES, List, PageHead, Row, TextInput, tr, useMedia, useUiLanguage } from "../../ui";
import { askForCard, importCards } from "./actions";
import { isUnfinished, kindName } from "./text";

const matches = (card: CharacterCard, query: string): boolean => {
  const words = [card.name, card.tagline, card.species, card.seriesName, ...card.tags].join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => words.includes(word));
};

/** Where a card stands: what someone who comes back to it wants to know first. */
function stateOf(card: CharacterCard) {
  if (isSealedCard(card)) {
    return <span className="studio-state"><Lock aria-hidden />{tr("保护卡", "Protected")}</span>;
  }
  return isUnfinished(card) ? <span className="studio-state">{tr("草稿", "Draft")}</span> : undefined;
}

export function StudioSide() {
  const cards = useStore((s) => s.cards);
  const current = useStore((s) => s.studioCardId);
  const all = useFeature("studio.edit");
  const wide = useMedia(WIDE);
  const [query, setQuery] = useState("");
  const { t } = useUiLanguage();
  const shown = useMemo(() => (query.trim() ? cards.filter((card) => matches(card, query.trim())) : cards), [cards, query]);

  return (
    <div className="stage-scroll studio-shelf">
      <PageHead title={t("创作", "Studio")} word="DOSSIER" turned={2} figure={cards.length || undefined}>
        <FileButton kind="plain" size="small" icon={<FileDown />} accept={IMPORT_TYPES} multiple onFiles={(files) => void importCards(files)}>
          {t("导入", "Import")}
        </FileButton>
      </PageHead>
      <div className="studio-new">
        <Button kind={wide ? "quiet" : "primary"} icon={<Plus />} onClick={() => void askForCard("character")}>
          {t("新角色", "New character")}
        </Button>
        {all && (
          <Button icon={<Plus />} onClick={() => void askForCard("world")}>{t("新世界", "New world")}</Button>
        )}
      </div>
      {cards.length > 0 && (
        <label className="studio-search">
          <Search aria-hidden />
          <TextInput type="search" value={query} onChange={setQuery} enterKeyHint="search"
            aria-label={t("在我的卡里找", "Search my cards")} placeholder={t("名字、标签、系列", "Name, tag or series")} />
        </label>
      )}
      <List className="studio-cards" label={t("我的卡", "My cards")}>
        {shown.map((card) => (
          <Row
            key={card.id}
            className="studio-card"
            lead={<Avatar card={card} size={44} />}
            title={card.name || t("没有名字", "No name")}
            text={[kindName(card), card.seriesName || cardLine(card, t("你", "you"))].filter(Boolean).join(" · ")}
            meta={stateOf(card)}
            current={wide && card.id === current}
            onClick={() => void openStudio(card.id)}
          />
        ))}
      </List>
      {!cards.length && (
        <Empty title={t("还没有卡", "No cards yet")} text={t("给角色起个名字就能开始。别处的卡也能导进来。", "A name is enough to start. Cards from other apps can be imported.")} />
      )}
      {cards.length > 0 && !shown.length && <p className="studio-none">{t(`没有找到「${query.trim()}」。`, `Nothing found for “${query.trim()}”.`)}</p>}
      {all && (
        <Button kind="plain" size="small" className="studio-migrate" icon={<ArrowRightLeft />} onClick={() => openDialog("migrate")}>
          {t("从 FurryBar 搬过来", "Move over from FurryBar")}
        </Button>
      )}
    </div>
  );
}
