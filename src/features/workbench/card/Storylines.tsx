import { patchSession } from "../../../state/data";
import { selectSession } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { CharacterCard } from "../../../types/models";
import { Choices, Section, useUiLanguage } from "../../../ui";

const MAIN = "";

/** Which way the story of this chat goes. */
export function Storylines({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const session = useStore(selectSession);
  if (!session || !card.storylines?.length) return null;
  const lines = [...card.storylines].sort((a, b) => a.sortOrder - b.sortOrder);
  const current = lines.some((line) => line.id === session.activeStorylineId) ? session.activeStorylineId! : MAIN;
  return (
    <Section
      title={t("故事线", "Storylines")}
      about={t("换了以后从下一条回复起生效，已有的消息不变。", "A change counts from the next reply. What was written stays.")}
    >
      <Choices
        label={t("故事线", "Storylines")}
        value={current}
        onChange={(id) => void patchSession(session.id, { activeStorylineId: id || undefined })}
        options={[
          { value: MAIN, label: t("主线", "Main line"), help: t("只按角色卡走", "Only the card itself") },
          ...lines.map((line) => ({ value: line.id, label: line.title, help: line.summary })),
        ]}
      />
    </Section>
  );
}
