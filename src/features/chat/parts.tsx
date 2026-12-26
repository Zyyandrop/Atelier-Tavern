import type { ReactNode } from "react";
import { PenLine } from "lucide-react";
import { useLongPress } from "../../hooks/useLongPress";
import { lookOf } from "../../looks";
import { selectSettings } from "../../state/selectors";
import { getState, useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Avatar, IconButton, useUiLanguage } from "../../ui";
import { takeOff } from "./flight";
import { selectWriting, useRoom } from "./room";

/* What a finished turn and one being written have in common. */

/** Who speaks: a picture and the name, once until someone else speaks. */
export function Speaker({ card, name, onClick, children }: {
  card?: CharacterCard | null;
  name: string;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const { t } = useUiLanguage();
  const face = (
    <>
      {card !== null && <Avatar card={card} name={name} size={28} />}
      <span>{name}</span>
    </>
  );
  return (
    <header className="turn-name">
      {onClick ? (
        <button type="button" className="turn-who" onClick={onClick} aria-label={t(`${name}，看详情`, `${name}, details`)}>{face}</button>
      ) : (
        <span className="turn-who">{face}</span>
      )}
      {children}
    </header>
  );
}

/** The actions a reply offers. A tap sends one; the pen, or holding it, puts it into the field first. */
export function Offers({ choices, live }: { choices: string[]; live?: boolean }) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const busy = useStore(selectWriting);
  const press = useLongPress();
  if (!choices.length) return null;
  return (
    <ol className="offers" aria-label={t("可以这样做", "What you could do")}>
      {choices.map((choice, i) => (
        <li key={i} className="offer">
          <button
            type="button"
            className="offer-send"
            disabled={busy || live}
            {...press.bind<HTMLButtonElement>(() => room.take(choice))}
            onClick={(e) => {
              if (press.consumeClick(e)) return;
              lookOf(selectSettings(getState()).uiStyle).onChoice?.(e.currentTarget.parentElement!);
              takeOff(e.currentTarget.parentElement);
              room.send(choice);
            }}
          >
            <span className="offer-mark figure" aria-hidden>{i + 1}</span>
            <span className="offer-text">{choice.replace(/\*\*/g, "")}</span>
          </button>
          <IconButton
            size="small" className="offer-take" disabled={busy || live}
            label={t("放进输入框，改了再发", "Put it into the field to change it")} onClick={() => room.take(choice)}
          >
            <PenLine />
          </IconButton>
        </li>
      ))}
    </ol>
  );
}
