import { getTrailingActionChoiceSlots } from "../../engine/memory-utils";
import { updateSettings } from "../../state/data";
import { openSettings } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { setMemorySteps } from "../../state/sessions";
import { useStore } from "../../state/store";
import { Button, Choices, Field, Segmented, Switch, useUiLanguage } from "../../ui";
import { budgetOptions, choiceWord, judgeOptions, MEMORY_STEPS, pacingOptions } from "./words";

export function RoutingField() {
  const { t } = useUiLanguage();
  const { smartRoutingEnabled, smartRoutingBudget, smartRoutingJudge } = useStore(selectSettings);
  return (
    <>
      <Switch
        label={t("智能分流", "Smart routing")}
        help={t("每轮按剧情挑模型：平常省，要紧处用好的。", "Picks a model each turn: a cheap one for everyday scenes, a good one when it counts.")}
        checked={smartRoutingEnabled}
        onChange={(on) => void updateSettings({ smartRoutingEnabled: on })}
      />
      {smartRoutingEnabled && (
        <div className="models-sub">
          <Field label={t("预算", "Budget")}>
            <Segmented
              label={t("预算", "Budget")}
              value={smartRoutingBudget}
              options={budgetOptions()}
              onChange={(budget) => void updateSettings({ smartRoutingBudget: budget })}
            />
          </Field>
          <Field
            label={t("谁来判断剧情", "Who judges the scene")}
            help={t("小模型看得更准，每轮多花一点点。", "A small model judges better and costs a tiny bit each turn.")}
          >
            <Segmented
              label={t("谁来判断剧情", "Who judges the scene")}
              value={smartRoutingJudge}
              options={judgeOptions()}
              onChange={(judge) => void updateSettings({ smartRoutingJudge: judge })}
            />
          </Field>
        </div>
      )}
    </>
  );
}

export function MemoryField() {
  const { t } = useUiLanguage();
  const { memoryAutoArchiveSteps: steps } = useStore(selectSettings);
  // A backup may hold a number that is not offered here.
  const offered = MEMORY_STEPS.some((s) => s === steps) ? [...MEMORY_STEPS] : [...MEMORY_STEPS, steps].sort((a, b) => a - b);
  return (
    <Field
      label={t("每几步归档一次记忆", "Turns between memory chapters")}
      help={t("旧的对话会缩成一章长期记忆，故事很长也不忘事。现在这段对话也跟着改。", "Older turns become a chapter of long-term memory. The open chat follows too.")}
    >
      <Segmented
        label={t("每几步归档一次记忆", "Turns between memory chapters")}
        value={steps}
        options={offered.map((s) => ({ value: s, label: s ? String(s) : t("手动", "By hand") }))}
        onChange={(next) => void setMemorySteps(next)}
      />
    </Field>
  );
}

export function ChoicesField() {
  const { t } = useUiLanguage();
  const { enableTrailingActionChoices: on, trailingActionChoicesCount: count, contentRating, intimacyPacing } =
    useStore(selectSettings);
  const grown = contentRating.startsWith("18+");
  const kinds = getTrailingActionChoiceSlots(count, grown ? intimacyPacing : "slow_burn").map((s) => choiceWord(s.tag));
  return (
    <>
      <Switch
        label={t("行动选项", "Action choices")}
        help={
          on
            ? t("回复末尾给出下一步，点一下就行，也可以自己写。", "Replies end with next steps to tap. You can still write your own.")
            : t("关着。角色卡自己要求时还会给。", "Off. A card may still ask for them itself.")
        }
        checked={on}
        onChange={(enable) => void updateSettings({ enableTrailingActionChoices: enable })}
      />
      {on && (
        <div className="models-sub">
          <Field label={t("给几个", "How many")} help={[...new Set(kinds)].join(t("、", ", "))}>
            <Segmented
              label={t("给几个", "How many")}
              value={count}
              options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))}
              onChange={(n) => void updateSettings({ trailingActionChoicesCount: n })}
            />
          </Field>
        </div>
      )}
    </>
  );
}

export function PacingField() {
  const { t } = useUiLanguage();
  const { contentRating, intimacyPacing } = useStore(selectSettings);
  if (!contentRating.startsWith("18+")) {
    return (
      <Field
        label={t("亲密推进", "Intimacy")}
        help={t(`分级是 ${contentRating}，这一项只在 18+ 起作用。`, `The rating is ${contentRating}. This only applies to 18+.`)}
        action={
          <Button kind="plain" size="small" onClick={() => openSettings("chat")}>{t("看分级", "Rating")}</Button>
        }
      >
        {null}
      </Field>
    );
  }
  return (
    <Field label={t("亲密推进", "Intimacy")}>
      <Choices
        label={t("亲密推进", "Intimacy")}
        value={intimacyPacing}
        options={pacingOptions()}
        onChange={(pacing) => void updateSettings({ intimacyPacing: pacing })}
      />
    </Field>
  );
}
