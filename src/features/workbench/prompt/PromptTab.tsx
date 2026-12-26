import { useFeature } from "../../../modes/features";
import { selectPromptPreset } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { Empty, Section, Switch, useUiLanguage } from "../../../ui";
import { changePreset } from "../parts/save";
import { Blocks } from "./Blocks";
import { PresetBar } from "./PresetBar";
import { Rating } from "./Rating";

export function PromptTab() {
  const { t } = useUiLanguage();
  const preset = useStore(selectPromptPreset);
  const canOrder = useFeature("bench.promptOrder");
  const canRate = useFeature("bench.rating");
  if (!preset) return <Empty title={t("没有提示词预设", "There is no prompt preset")} />;
  const raw = Boolean(preset.rawPassthrough);
  return (
    <>
      <PresetBar preset={preset} />
      {canOrder && <Blocks preset={preset} />}
      {canRate && <Rating isRaw={raw} />}
      <Section title={t("应用自己加的规则", "Rules the app adds")}>
        <div>
          <Switch
            checked={raw}
            onChange={(rawPassthrough) => void changePreset(preset.id, () => ({
              rawPassthrough, ...(rawPassthrough ? { enforcePersonaAndStateBoundary: false } : {}),
            }))}
            label={t("原样发送这个预设", "Send this preset as it is")}
            help={t("不加分级、边界和默认的导演提示。适合导入的预设。", "Adds no rating, boundaries or default direction. For imported presets.")}
          />
          <Switch
            checked={preset.enforcePersonaAndStateBoundary && !raw}
            disabled={raw}
            onChange={(enforcePersonaAndStateBoundary) => void changePreset(preset.id, () => ({ enforcePersonaAndStateBoundary }))}
            label={t("分清你和别人", "Keep you and others apart")}
            help={raw
              ? t("预设原样发送时不起作用。", "Has no effect while the preset is sent as it is.")
              : t("不把你的身份套到路人身上，也不在正文里说出隐藏状态。", "Never gives your persona to passers-by, nor tells hidden states in the story.")}
          />
        </div>
      </Section>
    </>
  );
}
