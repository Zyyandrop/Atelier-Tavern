import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { CONTENT_RATING_OPTIONS } from "../../../engine/content-rating";
import { useFeature } from "../../../modes/features";
import { changeContentRating, patchSession, saveCard } from "../../../state/data";
import { advanceStory, requestReply } from "../../../state/generation";
import { openDialog } from "../../../state/navigation";
import { saveStoryDirection } from "../../../state/sessions";
import {
  isToolCallingOn, isWebSearchOn, selectApiPreset, selectCard, selectLastMessage, selectSession, selectSettings,
} from "../../../state/selectors";
import { errorText, notify, useStore } from "../../../state/store";
import type { ContentRating } from "../../../types/models";
import { Button, Row, Section, Segmented, Sheet, Switch, TextArea, tr, useUiLanguage } from "../../../ui";
import { selectModelLabel } from "../RoomHead";
import { selectMissing, selectWriting } from "../room";

const ABOUT_RATING: Record<ContentRating, () => string> = {
  "12+": () => tr("没有任何性暗示，专注剧情与日常。", "No innuendo at all. Story and everyday life."),
  "16+": () => tr("可以有含蓄的暧昧，不直接描写。", "Quiet romance, nothing explicit."),
  "18+": () => tr("成年人之间的亲密描写，避开血腥和猎奇。", "Intimacy between adults, without gore or shock."),
  "18+_intense": () => tr("成年人之间的内容不再过滤，请慎选。", "Nothing between adults is filtered. Choose with care."),
};

/** Where the story goes, and what the next replies are written with. All of it for this chat. */
export function ReplySheet({ open, onClose, speakerId }: { open: boolean; onClose: () => void; speakerId?: string }) {
  const { t } = useUiLanguage();
  const session = useStore(selectSession)!;
  const card = useStore(selectCard);
  const preset = useStore(selectApiPreset);
  const settings = useStore(selectSettings);
  const model = useStore(selectModelLabel);
  const last = useStore(selectLastMessage);
  const busy = useStore(selectWriting);
  const missing = useStore(selectMissing);
  const tools = useFeature("chat.webAndTools");
  const rates = useFeature("chat.rating");
  const saved = session.storyDirection ?? "";
  const [text, setText] = useState(saved);
  const changed = text.trim() !== saved;
  const canCallTools = preset?.protocol === "openrouter" || preset?.protocol === "openai";

  const save = async (writeOn: boolean) => {
    try {
      if (changed) await saveStoryDirection(text);
    } catch (err) {
      return notify(errorText(err));
    }
    onClose();
    if (writeOn) await (last?.role === "assistant" ? advanceStory(speakerId) : requestReply({ speakerId }));
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("剧情与回复", "Story and replies")}
      footer={
        <>
          <Button onClick={() => void save(false)} disabled={!changed}>{t("只保存走向", "Save direction")}</Button>
          <Button kind="primary" disabled={busy || Boolean(missing) || !text.trim()} onClick={() => void save(true)}>
            {t("照着往下写", "Write on from it")}
          </Button>
        </>
      }
    >
      <Section
        title={t("接下来的走向", "Where the story goes")}
        about={t("写给 AI 的悄悄话，角色不会看到，会一直生效到你改掉它。", "A quiet word to the AI. The characters don't see it. It holds until you change it.")}
      >
        <TextArea
          aria-label={t("接下来的走向", "Where the story goes")}
          value={text}
          onChange={setText}
          maxLength={4000}
          maxRows={10}
          placeholder={t("例：让他们在暴风雪里走散，先不要揭开信的内容", "Example: a snowstorm parts them. Don't reveal the letter yet")}
        />
      </Section>
      {(tools || rates) && (
        <Section title={t("回复方式", "How replies are written")}>
          <Row
            title={t("模型", "Model")}
            text={model || t("还没有选", "None yet")}
            onClick={() => {
              onClose();
              openDialog("models");
            }}
            end={<ChevronRight aria-hidden className="quiet-icon" />}
          />
          {tools && (
            <>
              <Switch
                label={t("联网搜索", "Web search")} help={t("回答前先上网查，会多花一点钱。", "Looks things up first. Costs a little more.")}
                checked={isWebSearchOn(session, preset)}
                onChange={(webSearchEnabled) => void patchSession(session.id, { webSearchEnabled })}
              />
              {canCallTools && (
                <Switch
                  label={t("掷骰与工具", "Dice and tools")} help={t("模型可以掷骰子、查世界书。", "The model may roll dice and look into the lorebook.")}
                  checked={isToolCallingOn(session, preset, settings)}
                  onChange={(toolCallingEnabled) => void patchSession(session.id, { toolCallingEnabled })}
                />
              )}
              {card && !session.isGroup && (
                <Switch
                  label={t("英文卡，中文回复", "Chinese replies from an English card")}
                  help={t("卡的原文照旧发送，只要求用中文写。", "The card is sent as it is. Only the replies are in Chinese.")}
                  checked={Boolean(card.englishLosslessCn)}
                  onChange={(englishLosslessCn) => void saveCard({ ...card, englishLosslessCn, updatedAt: Date.now() })}
                />
              )}
            </>
          )}
          {rates && (
            <div className="field">
              <span className="field-label">{t("内容分级", "Content rating")}</span>
              <Segmented
                label={t("内容分级", "Content rating")}
                value={settings.contentRating}
                options={CONTENT_RATING_OPTIONS.map((o) => ({ value: o.id, label: o.id === "18+_intense" ? t("18+ 慎选", "18+ all") : o.shortLabel }))}
                onChange={(rating) => void changeContentRating(rating)}
              />
              <p className="field-help">{ABOUT_RATING[settings.contentRating]()} {t("对所有对话生效。", "For all chats.")}</p>
            </div>
          )}
        </Section>
      )}
    </Sheet>
  );
}
