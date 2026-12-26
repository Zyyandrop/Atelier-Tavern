import { updateSettings } from "../../state/data";
import type { CharacterCard, LorebookEntry } from "../../types/models";
import { Button, tr, useUiLanguage } from "../../ui";
import { Hero } from "./Hero";
import { FirstText } from "./Opening";
import { Description } from "./Who";

/** What a card holds that the short form does not show. */
function hiddenIn(card: CharacterCard, entries: LorebookEntry[]): string[] {
  const n = card.alternateGreetings.length;
  const rules = card.responseFormat || card.freeModeRules || card.systemPrompt || card.postHistoryInstructions;
  return [
    (card.personality || card.scenario || card.mesExample) && tr("更细的设定", "more about the character"),
    n && tr(`${n} 个别的开头`, `${n} other openings`),
    card.storylines.length && tr(`${card.storylines.length} 条故事线`, `${card.storylines.length} storylines`),
    entries.length && tr(`${entries.length} 条世界书`, `${entries.length} lorebook entries`),
    rules && tr("回复规则", "reply rules"),
  ].filter((text): text is string => Boolean(text));
}

/** All that one needs to play: picture, name, a line, who it is, how it begins. */
export function ShortForm({ card, entries }: { card: CharacterCard; entries: LorebookEntry[] }) {
  const { t } = useUiLanguage();
  const hidden = hiddenIn(card, entries);
  return (
    <>
      <Hero card={card} />
      <Description card={card} />
      <FirstText card={card} rows={8} />
      {hidden.length > 0 && (
        <div className="studio-hidden">
          <p className="field-help">
            {t(`这张卡还有${hidden.join("、")}，玩的时候都有效。`, `This card also has ${hidden.join(", ")}. All of it counts when you play.`)}
          </p>
          <Button size="small" onClick={() => void updateSettings({ uiMode: "full" })}>{t("用完整模式改", "Edit in full mode")}</Button>
        </div>
      )}
    </>
  );
}
