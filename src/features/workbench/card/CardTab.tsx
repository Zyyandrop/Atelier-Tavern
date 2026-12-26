import { useState } from "react";
import { selectCard, selectCardMap, selectSession, selectSessionCardIds } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { isSealedCard } from "../../../engine/card-crypto";
import type { CharacterCard } from "../../../types/models";
import { Avatar, Empty, Switch, useUiLanguage } from "../../../ui";
import { Pages, usePage } from "../parts/Page";
import { patchCard } from "../parts/save";
import { Brings } from "./Brings";
import { CardHead } from "./CardHead";
import { CardPage } from "./CardPage";
import { Openings } from "./Openings";
import { SealedCard } from "./SealedCard";
import { Storylines } from "./Storylines";

export function CardTab() {
  const { t } = useUiLanguage();
  const lead = useStore(selectCard);
  const cards = useStore(selectCardMap);
  const ids = useStore(selectSessionCardIds);
  const [picked, setPicked] = useState<string | null>(null);
  const { page, open, close } = usePage<"edit">();
  const present = [...ids].flatMap((id) => cards.get(id) ?? []);
  const card = present.find((c) => c.id === picked) ?? lead ?? present[0];

  if (!card) {
    return (
      <Empty
        title={t("这张角色卡已经删除", "This card was deleted")}
        text={t("聊天记录还在，但没有角色可以接着演。", "The chat is still here, but there is no one to go on with.")}
      />
    );
  }
  const isLead = card.id === lead?.id;
  return (
    <Pages page={page && !isSealedCard(card) && <CardPage card={card} onBack={close} />}>
      {present.length > 1 && <Cast cards={present} current={card.id} onPick={setPicked} />}
      {isSealedCard(card)
        ? <SealedCard card={card} />
        : <CardHead card={card} onEdit={() => open("edit")} />}
      {isLead && <Storylines card={card} />}
      <Openings key={card.id} card={card} isLead={isLead} />
      {!isSealedCard(card) && <Brings card={card} />}
      {card.protection?.allowPlayerStyleTweak !== false && (
        <Switch
          checked={card.englishLosslessCn}
          onChange={(englishLosslessCn) => void patchCard(card.id, { englishLosslessCn })}
          label={t("英文卡，中文回复", "English card, Chinese replies")}
          help={t("设定和状态标签保持英文原样，只有正文写成地道的中文。", "The card and its status tags stay in English, only the story is written in Chinese.")}
        />
      )}
    </Pages>
  );
}

/** Everyone in a group chat. */
function Cast({ cards, current, onPick }: { cards: CharacterCard[]; current: string; onPick: (id: string) => void }) {
  const { t } = useUiLanguage();
  return (
    <div className="card-cast" role="group" aria-label={t("这场群聊里的角色", "Who is in this group")}>
      {cards.map((card) => (
        <button
          key={card.id}
          type="button"
          className="card-cast-one"
          aria-pressed={card.id === current}
          onClick={() => onPick(card.id)}
        >
          <Avatar card={card} size={48} />
          <span>{card.name}</span>
        </button>
      ))}
    </div>
  );
}
