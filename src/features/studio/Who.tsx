import { ImageOff } from "lucide-react";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import type { CardKind, CharacterCard } from "../../types/models";
import { Button, Choices, Disclosure, Field, FileButton, useUiLanguage } from "../../ui";
import { editCard } from "./edits";
import { exampleFor } from "./examples";
import { Line, Writing } from "./fields";
import { PaintButton } from "./CardPicture";
import { setPicture } from "./picture";

export function Description({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const world = card.cardKind === "world";
  return (
    <Writing
      label={world ? t("这是什么地方", "What place this is") : t("是谁", "Who this is")}
      value={card.description}
      save={(description) => void editCard(card.id, { description })}
      example={exampleFor(card).description}
      rows={8}
      help={world
        ? t("地方、住的人、谁说了算。几百字就够，每一轮都会发给模型。", "The place, who lives there, who decides. A few hundred words are enough: all of it is sent in every round.")
        : t("长相、脾气、过去，和别人不一样的地方。几百字就够，每一轮都会发给模型。", "Looks, temper, past, and what sets them apart. A few hundred words are enough: all of it is sent in every round.")}
    />
  );
}

/** Who they are, in full. Picture, name and line stand above it. */
export function Who({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const world = card.cardKind === "world";
  const example = exampleFor(card);
  const set = (key: "personality" | "scenario" | "mesExample" | "species") => (text: string) =>
    void editCard(card.id, { [key]: text });
  return (
    <>
      <Description card={card} />
      <Writing
        label={world ? t("风气和规矩", "Customs and rules") : t("脾气和习惯", "Temper and habits")}
        value={card.personality} save={set("personality")} example={example.personality} rows={3}
        help={world ? undefined : t("人前人后的差别、口头禅、会躲开的话题。", "How they differ in company and alone, pet phrases, subjects they avoid.")}
      />
      <Writing
        label={t("故事开始的时候", "When the story begins")}
        value={card.scenario} save={set("scenario")} example={example.scenario} rows={3}
        help={t("时间、地点、眼前的事。{{user}} 会换成玩家的名字。", "Time, place and what is going on. {{user}} becomes the name of the player.")}
      />
      {!world && (
        <Writing
          label={t("说话的样子", "How they talk")}
          value={card.mesExample} save={set("mesExample")} example={example.mesExample} rows={4}
          help={t("一两段对话样子，比形容词管用。", "One or two bits of dialogue do more than adjectives.")}
        />
      )}
      <Disclosure title={t("种族、卡的种类、聊天背景", "Species, kind of card, chat background")} className="studio-more">
        <div className="studio-stack">
          {!world && (
            <Line label={t("种族", "Species")} value={card.species ?? ""} save={set("species")} example={t("赤狐、灰狼、雪豹、东方龙", "Red fox, grey wolf, snow leopard, eastern dragon")} />
          )}
          <Field label={t("这张卡是", "This card is")}>
            <Choices<CardKind>
              label={t("卡的种类", "Kind of card")}
              value={card.cardKind}
              onChange={(cardKind) => void editCard(card.id, { cardKind })}
              options={[
                { value: "character", label: t("一个角色", "A character"), help: t("用自己的声音说话，在群聊里是其中一员。", "Speaks with a voice of its own. In a group chat it is one of the members.") },
                { value: "world", label: t("一个世界", "A world"), help: t("提供地方和规矩，在群聊里当旁白，几个角色共用。", "Gives the place and its rules. In a group chat it is the narrator all characters share.") },
              ]}
            />
          </Field>
          <Background card={card} />
        </div>
      </Disclosure>
    </>
  );
}

function Background({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const url = useAssetUrl(card.backgroundAssetId);
  return (
    <Field label={t("聊天背景", "Chat background")} help={t("竖着的图最合适，9:16。", "An upright picture suits best, 9:16.")}>
      <div className="studio-background">
        {url && <img src={url} alt={t("现在的背景", "The present background")} />}
        <FileButton image onFiles={([file]) => void setPicture(card.id, "background", file)}>
          {card.backgroundAssetId ? t("换一张", "Change") : t("选一张图", "Pick a picture")}
        </FileButton>
        <PaintButton card={card} kind="background" />
        {card.backgroundAssetId && (
          <Button kind="plain" icon={<ImageOff />} onClick={() => void setPicture(card.id, "background", null)}>{t("不要背景", "Remove")}</Button>
        )}
      </div>
    </Field>
  );
}
