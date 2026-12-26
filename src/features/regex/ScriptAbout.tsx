import { useState } from "react";
import { selectSettings } from "../../state/selectors";
import { updateSettings } from "../../state/data";
import { getState } from "../../state/store";
import type { RegexScript } from "../../types/models";
import { Button, confirm, Sheet, useUiLanguage } from "../../ui";
import { groupOf, problemOf, type ScriptGroup } from "./model";
import { depthText, groupTitle, patternInfo, placementNames, problemText } from "./words";

/** For those who don't edit scripts: what one does, in words. */
export function ScriptAbout({ script, groups, onClose, onEdit }: {
  script: RegexScript | null;
  groups: readonly ScriptGroup[];
  onClose: () => void;
  onEdit: (script: RegexScript) => void;
}) {
  const { t } = useUiLanguage();
  const [shown, setShown] = useState(script);
  if (script && script !== shown) setShown(script);
  if (!shown) return null;

  const group = groupOf(groups, shown);
  const problem = problemOf(shown);
  const depth = depthText(shown);
  const effect =
    shown.markdownOnly && shown.promptOnly
      ? t("改聊天里看到的和发给模型的内容，记录不变。", "Changes what you see and what the model gets. The chat itself stays as it is.")
      : shown.markdownOnly
        ? t("只改聊天里看到的内容，记录和发给模型的不变。", "Changes only what you see. The chat itself and what the model gets stay as they are.")
        : shown.promptOnly
          ? t("只改发给模型的内容，你看到的不变。", "Changes only what the model gets. What you see stays as it is.")
          : t("直接改写聊天记录，改过的内容不能还原。", "Rewrites the chat itself. What it changed can't be restored.");

  const toDeveloper = async () => {
    const sure = await confirm({
      title: t("切换到开发者模式？", "Switch to developer mode?"),
      text: t(
        "会多出正则编辑、调试器、提示词编排和全部参数。随时可以在设置里换回来。",
        "Adds the regex editor, the debugger, prompt order and every parameter. You can switch back in the settings at any time."
      ),
      confirm: t("切换", "Switch"),
    });
    if (!sure) return;
    onClose();
    await updateSettings({ uiMode: "dev" });
    if (selectSettings(getState()).uiMode === "dev") onEdit(shown);
  };

  return (
    <Sheet
      open={script !== null}
      onClose={onClose}
      title={shown.scriptName}
      className="regex-about"
      footer={<Button onClick={() => void toDeveloper()}>{t("在开发者模式里编辑", "Edit in developer mode")}</Button>}
    >
      <p className="regex-about-effect">{problem ? problemText(problem) : effect}</p>
      <dl className="regex-facts">
        <dt>{t("查找", "Finds")}</dt>
        <dd>
          <code className="mono">{shown.findRegex || "—"}</code>
          {shown.findRegex && <span className="field-help">{patternInfo(shown.findRegex, shown.substituteRegex !== 0).text}</span>}
        </dd>
        <dt>{t("替换为", "Puts in")}</dt>
        <dd>{shown.replaceString ? <code className="mono">{shown.replaceString}</code> : t("什么都不放，直接删去", "Nothing: what is found is removed")}</dd>
        {shown.trimStrings.length > 0 && (
          <>
            <dt>{t("修剪掉", "Trims out")}</dt>
            <dd><code className="mono">{shown.trimStrings.join("\n")}</code></dd>
          </>
        )}
        <dt>{t("作用于", "Affects")}</dt>
        <dd>
          {placementNames(shown) || t("没有勾选", "Nothing")}
          {depth && <span className="field-help">{depth}</span>}
        </dd>
        {shown.extractAsStatePanel && (
          <>
            <dt>Atelier</dt>
            <dd>{t("替换后的内容收进消息下面的状态栏", "What it puts in goes to the panel below the message")}</dd>
          </>
        )}
        {group && (
          <>
            <dt>{t("属于", "Belongs to")}</dt>
            <dd>{groupTitle(group.type)}{group.owner && ` · ${group.owner}`}</dd>
          </>
        )}
      </dl>
    </Sheet>
  );
}
