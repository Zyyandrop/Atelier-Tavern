import { PenTool, Plus } from "lucide-react";
import { openStudio } from "../../../state/navigation";
import type { CharacterCard } from "../../../types/models";
import { Button, confirmDelete, Section, useUiLanguage } from "../../../ui";
import { Page } from "../parts/Page";
import { SavedField } from "../parts/SavedField";
import { patchCard } from "../parts/save";
import { useTextSheet, type EditableText } from "../parts/TextSheet";

type TextField = "description" | "personality" | "scenario" | "systemPrompt" | "firstMes";

/** The texts of a card that are changed most. Everything else is in the studio. */
export function CardPage({ card, onBack }: { card: CharacterCard; onBack: () => void }) {
  const { t } = useUiLanguage();
  const { edit, sheet } = useTextSheet();
  const fields: ReadonlyArray<{ id: TextField; label: string; rows: number; help?: string }> = [
    { id: "description", label: t("设定", "Description"), rows: 5, help: t("外貌、来历、和别人的关系。", "Looks, past, and ties to others.") },
    { id: "personality", label: t("性格", "Personality"), rows: 2 },
    { id: "scenario", label: t("场景", "Scenario"), rows: 3, help: t("故事从哪里、从什么时候开始。", "Where and when the story begins.") },
    { id: "systemPrompt", label: t("给模型的指令", "Instructions for the model"), rows: 2, help: t("只对这张卡有效。", "Only for this card.") },
    { id: "firstMes", label: t("开场白", "Opening"), rows: 4, help: t("改动只影响之后新开的对话。", "A change counts for new chats.") },
  ];
  const saveAlternate = (at: number, text: string) =>
    patchCard(card.id, (now) => ({ alternateGreetings: now.alternateGreetings.map((g, i) => (i === at ? text : g)) }));
  const texts: EditableText[] = [
    ...fields.map(({ id, label }) => ({
      id, label, about: `角色卡「${card.name}」· ${label}`, text: card[id], save: (text: string) => patchCard(card.id, { [id]: text }),
    })),
    ...card.alternateGreetings.map((text, i) => ({
      id: `alt-${i}`, label: t(`备选开场白 ${i + 1}`, `Alternative opening ${i + 1}`), about: `角色卡「${card.name}」· 备选开场白`,
      text, save: (next: string) => saveAlternate(i, next),
    })),
  ];
  const enlarge = (first: string) => edit({ title: card.name, texts, first });
  const remove = async (at: number) => {
    const text = card.alternateGreetings[at];
    if (text.trim() && !(await confirmDelete(t(`删除备选开场白 ${at + 1}？`, `Delete alternative opening ${at + 1}?`),
      t("已经开始的对话不受影响。", "Chats that have begun keep theirs.")))) return;
    void patchCard(card.id, (now) => ({ alternateGreetings: now.alternateGreetings.filter((_, i) => i !== at) }));
  };

  return (
    <Page title={card.name || t("没有名字", "No name")} onBack={onBack} backLabel={t("回到角色", "Back to the card")}>
      <div className="bench-form">
        <SavedField label={t("名字", "Name")} value={card.name} save={(name) => patchCard(card.id, { name })} />
        <SavedField label={t("一句话介绍", "One line about it")} value={card.tagline} save={(tagline) => patchCard(card.id, { tagline })} />
        {fields.map(({ id, label, rows, help }) => (
          <SavedField key={id} label={label} rows={rows} maxRows={10} help={help} value={card[id]}
            save={(text) => patchCard(card.id, { [id]: text })} onEnlarge={() => enlarge(id)} />
        ))}
      </div>
      <Section
        title={t("备选开场白", "Alternative openings")}
        action={
          <Button size="small" icon={<Plus />}
            onClick={() => void patchCard(card.id, (now) => ({ alternateGreetings: [...now.alternateGreetings, ""] }))}>
            {t("加一条", "Add")}
          </Button>
        }
      >
        {card.alternateGreetings.length === 0 && (
          <p className="field-help">{t("还没有。新开对话时，它们和开场白一起可以翻页挑选。", "None yet. In a new chat they are there to swipe through, next to the opening.")}</p>
        )}
        {card.alternateGreetings.map((text, i) => (
          <div key={i} className="card-alternate">
            <SavedField label={t(`备选 ${i + 1}`, `Alternative ${i + 1}`)} rows={3} maxRows={10} value={text}
              save={(next) => saveAlternate(i, next)} onEnlarge={() => enlarge(`alt-${i}`)} />
            <Button size="small" kind="plain" className="bench-delete" onClick={() => void remove(i)}>{t("删除", "Delete")}</Button>
          </div>
        ))}
      </Section>
      <div className="bench-foot">
        <p className="field-help">{t("故事线、回复格式、图片和发布在创作站里改。", "Storylines, reply format, pictures and publishing are in the studio.")}</p>
        <Button icon={<PenTool />} onClick={() => void openStudio(card.id)}>{t("去创作站", "Open in the studio")}</Button>
      </div>
      {sheet}
    </Page>
  );
}
