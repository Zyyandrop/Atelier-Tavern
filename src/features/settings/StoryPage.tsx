import { useFeature } from "../../modes/features";
import { changeContentRating } from "../../state/data";
import { openSection, openWorkbench } from "../../state/navigation";
import { selectApiPreset, selectSession, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ContentRating } from "../../types/models";
import { Choices, List, Section, useUiLanguage } from "../../ui";
import { lengthOf, memoryLabel, openModels, pacingOptions, styleOf, type ModelsPart } from "../models";
import { LinkRow } from "./LinkRow";

function Rating() {
  const { t } = useUiLanguage();
  const { contentRating, useCustomRatingDirective } = useStore(selectSettings);
  const session = useStore(selectSession);
  const ownRule = useFeature("bench.rating");
  const options: Array<{ value: ContentRating; label: string; help: string }> = [
    { value: "12+", label: t("12+ 全年龄", "12+ for everyone"), help: t("只有剧情、冒险和日常，没有性暗示。", "Plot, adventure and daily life. No sexual hints.") },
    { value: "16+", label: t("16+ 轻恋爱", "16+ light romance"), help: t("可以有含蓄的暧昧，不写露骨的。", "Feelings and tension, never explicit.") },
    { value: "18+", label: t("18+ 成人", "18+ adult"), help: t("成年人之间的亲密可以写。工坊仍挡下血腥、猎奇等雷点。", "Intimacy between adults. The workshop still leaves out gore and extreme themes.") },
    { value: "18+_intense", label: t("18+ 慎选", "18+ unfiltered"), help: t("写得更直接，工坊也不再挡雷点。", "More direct, and the workshop no longer leaves anything out.") },
  ];
  return (
    <Section
      title={t("分级", "Rating")}
      about={t("对话、润色和工坊一起用这一个。任何分级都不会写未成年人的性内容。", "One setting for chats, polishing and the workshop. No rating ever allows sexual content with minors.")}
    >
      <Choices
        label={t("分级", "Rating")}
        value={contentRating}
        options={options}
        onChange={(rating) => void changeContentRating(rating)}
      />
      {ownRule && (
        <List>
          <LinkRow
            title={t("自己写的分级规则", "Your own rating rule")}
            text={
              session
                ? t("在工作台的「提示词」里写。", "Written in the workbench, under “Prompt”.")
                : t("先打开一段对话，再到工作台的「提示词」里写。", "Open a chat first, then find it in the workbench under “Prompt”.")
            }
            value={useCustomRatingDirective ? t("在用", "in use") : t("没有用", "off")}
            onClick={() => {
              openSection("chat");
              if (session) openWorkbench("prompt");
            }}
          />
        </List>
      )}
    </Section>
  );
}

/** What belongs to a story. The switches are in the window that also opens from the chat; here one sees them all. */
export function StoryPage() {
  const { t } = useUiLanguage();
  const set = useStore(selectSettings);
  const preset = useStore(selectApiPreset);
  const hiddenBlocks = useFeature("model.hiddenBlocks");
  const grown = set.contentRating.startsWith("18+");
  const row = (part: ModelsPart, title: string, text: string, value?: string) => (
    <LinkRow
      key={title}
      title={title}
      text={text}
      value={value}
      onClick={() => openModels(part)}
    />
  );
  return (
    <>
      <Rating />
      <Section title={t("怎么讲故事", "How the story is told")} about={t("这些在对话里点模型的名字也能改。", "You can also change these from a chat, by the name of the model.")}>
        <List>
          {preset && row("reply", t("回复长度", "Reply length"), t("一条回复最多写多长", "The most a reply may take"), lengthOf(preset.maxTokens).label())}
          {preset && row("reply", t("文风", "Writing style"), t("稳重还是奔放", "Steady or bold"), styleOf(preset).label())}
          {row("story", t("行动选项", "Action choices"), t("回复末尾给出的下一步", "Next steps at the end of a reply"),
            set.enableTrailingActionChoices ? t(`${set.trailingActionChoicesCount} 个`, `${set.trailingActionChoicesCount}`) : t("关", "off"))}
          {row("story", t("长期记忆", "Long-term memory"), t("旧的对话多久缩成一章", "When older turns become a chapter"), memoryLabel(set.memoryAutoArchiveSteps))}
          {row("story", t("亲密推进", "Intimacy"), t("只在 18+ 起作用", "Only applies to 18+"),
            grown ? String(pacingOptions().find((o) => o.value === set.intimacyPacing)?.label ?? "") : "—")}
          {row("model", t("智能分流", "Smart routing"), t("按剧情自动换模型", "Another model as the scene needs it"), set.smartRoutingEnabled ? t("开", "on") : t("关", "off"))}
          {hiddenBlocks && row("params", t("隐藏块协议", "Hidden block protocol"), t("给模型的导演指令", "Director instructions for the model"),
            { smart: t("智能", "smart"), slim: t("精简", "compact"), raw: t("只用原卡", "card only") }[set.hiddenBlockMode])}
        </List>
      </Section>
    </>
  );
}
