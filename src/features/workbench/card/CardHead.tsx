import { useState } from "react";
import { Braces, FileJson, Image, MoreHorizontal, PenTool, Pencil } from "lucide-react";
import { cardLine } from "../../../engine/card-text";
import { useFeature } from "../../../modes/features";
import { exportCard } from "../../../state/library";
import { openStudio } from "../../../state/navigation";
import { selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { CharacterCard } from "../../../types/models";
import { Avatar, Button, Disclosure, MenuButton, useUiLanguage } from "../../../ui";
import { useJsonSheet } from "../parts/JsonSheet";

/** The portrait with the name and the line of a card. */
export function CardFace({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const facts = [
    card.cardKind === "world" ? t("世界", "World") : card.species,
    card.creator && t(`作者 ${card.creator}`, `by ${card.creator}`),
    card.characterVersion && t(`版本 ${card.characterVersion}`, `v${card.characterVersion}`),
  ].filter(Boolean);
  return (
    <div className="card-face">
      <Avatar card={card} size={96} className="card-portrait" />
      <div className="card-face-text">
        <h3 className="card-name">{card.name}</h3>
        {card.tagline && <p className="card-line">{cardLine(card, t("你", "you"))}</p>}
        <p className="field-help">{facts.join(" · ")}</p>
      </div>
    </div>
  );
}

export function CardHead({ card, onEdit }: { card: CharacterCard; onEdit: () => void }) {
  const { t } = useUiLanguage();
  const { workshopTag } = useStore(selectSettings);
  const canSeeJson = useFeature("bench.rawJson");
  const { show, sheet } = useJsonSheet();
  const texts = [
    { title: t("设定", "Description"), text: card.description },
    { title: t("性格", "Personality"), text: card.personality },
    { title: t("场景", "Scenario"), text: card.scenario },
    { title: t("作者的话", "Notes by the author"), text: card.creatorNotes },
  ].filter((one) => one.text.trim());
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="section card-head">
      <CardFace card={card} />
      <div className="bench-row-actions">
        <Button icon={<Pencil />} onClick={onEdit}>{t("编辑", "Edit")}</Button>
        <Button icon={<PenTool />} onClick={() => void openStudio(card.id)}>{t("去创作站", "Open in the studio")}</Button>
        <MenuButton
          label={t("导出和更多", "Export and more")}
          icon={<MoreHorizontal />}
          items={[
            { label: t("导出成图片", "Export as a picture"), help: "PNG", icon: <Image />, onSelect: () => void exportCard(card.id, "png", { tag: workshopTag }) },
            { label: t("导出成文件", "Export as a file"), help: "JSON", icon: <FileJson />, onSelect: () => void exportCard(card.id, "json", { tag: workshopTag }) },
            canSeeJson && {
              label: t("看原始数据", "Raw data"),
              icon: <Braces />,
              separated: true,
              onSelect: () => show({ title: card.name, file: card.name, value: card }),
            },
          ]}
        />
      </div>
      {texts.length > 0 && (
        <div className="bench-folds">
          {texts.map((one) => (
            <Disclosure key={one.title} title={one.title} open={open === one.title}
              onToggle={(isOpen) => setOpen(isOpen ? one.title : null)}>
              <p className="bench-prose">{one.text}</p>
            </Disclosure>
          ))}
        </div>
      )}
      {sheet}
    </section>
  );
}
