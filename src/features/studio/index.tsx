import { isSealedCard } from "../../engine/card-crypto";
import { selectCardMap } from "../../state/selectors";
import { derive, useStore } from "../../state/store";
import { Editor } from "./Editor";
import { SealedCard } from "./SealedCard";
import { Start } from "./Start";
import "./studio.css";
import "./polish.css";

export { StudioSide } from "./Side";

const selectStudioCard = derive([selectCardMap, (s) => s.studioCardId], (cards, id) => (id && cards.get(id)) || null);

export function StudioMain() {
  const card = useStore(selectStudioCard);
  if (!card) return <Start />;
  // The key keeps what is typed with its own card.
  return isSealedCard(card) ? <SealedCard key={card.id} card={card} /> : <Editor key={card.id} card={card} />;
}
