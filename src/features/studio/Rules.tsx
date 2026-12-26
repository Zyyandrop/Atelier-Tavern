import { isLikelyEnglishCard } from "../../engine/card-io";
import { useFeature } from "../../modes/features";
import type { CharacterCard } from "../../types/models";
import { Disclosure, Switch, useUiLanguage } from "../../ui";
import { Blueprint } from "./Blueprint";
import { editCard, type TextKey } from "./edits";
import { ruleExample } from "./examples";
import { Writing } from "./fields";
import { Templates } from "./Templates";

/** How the model has to answer. All of it may stay empty. */
export function Rules({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const templates = useFeature("studio.protocol");
  const blueprint = useFeature("studio.blueprint");
  const example = ruleExample();
  const field = (key: TextKey & keyof typeof example) => ({
    value: card[key], save: (text: string) => void editCard(card.id, { [key]: text }), example: example[key],
  });
  return (
    <>
      <Writing {...field("responseFormat")} label={t("回复的格式", "Format of the reply")} rows={5}
        help={t("长短、分段、结尾要不要给选项、有没有状态栏。", "Length, paragraphs, whether it ends with choices or a status panel.")} />
      {templates && <Templates card={card} />}
      <Writing {...field("freeModeRules")} label={t("自由行动", "Free play")} rows={3}
        help={t("玩家离开故事线自己走的时候，哪些事不能乱。", "What must hold when the player leaves the storyline and goes their own way.")} />
      <LosslessSwitch card={card} />
      <Disclosure title={t("给模型的指令", "Instructions for the model")} className="studio-more"
        meta={card.systemPrompt || card.postHistoryInstructions ? t("写了", "Written") : undefined}>
        <div className="studio-stack">
          <Writing {...field("systemPrompt")} label={t("放在设定后面", "After the character")} rows={3}
            help={t("这张卡必须守住的事。", "What this card must hold to.")} />
          <Writing {...field("postHistoryInstructions")} label={t("放在对话最后", "At the end of the chat")} rows={3}
            help={t("离回复最近，模型最听这里的。写短一点。", "Closest to the reply, so the model heeds it most. Keep it short.")} />
        </div>
      </Disclosure>
      {blueprint && <Blueprint card={card} />}
    </>
  );
}

/** Keeps an English card as it is, and asks for Chinese replies. */
export function LosslessSwitch({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const english = isLikelyEnglishCard(card);
  return (
    <Switch
      checked={card.englishLosslessCn}
      onChange={(englishLosslessCn) => void editCard(card.id, { englishLosslessCn })}
      label={t("英文卡，中文回复", "English card, Chinese replies")}
      help={english
        ? t("这张卡是英文写的。打开后设定一字不改，只要求模型用中文写。", "This card is written in English. When on, nothing in it changes, but the model is told to write Chinese.")
        : t("设定保持英文原样，只要求模型用中文写。中文卡用不着。", "The English text stays as it is, only the replies are Chinese. Not needed for Chinese cards.")}
    />
  );
}
