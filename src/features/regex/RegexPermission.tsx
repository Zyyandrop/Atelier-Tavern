/** Asks once per card or preset. After SillyTavern's `embeddedScripts.html` and `presetEmbeddedScripts.html`. */
import { useState } from "react";
import { isShown, useMode } from "../../modes/features";
import { allowRegexOwners } from "../../state/data";
import { WIDE } from "../../state/navigation";
import { selectRegexPermissionRequest, type RegexPermissionRequest } from "../../state/selectors";
import { useStore } from "../../state/store";
import { Button, Sheet, useMedia, useUiLanguage } from "../../ui";

/** The window leaves before the next question comes, so that a quick second tap answers nothing. */
const PAUSE_MS = 450;

export function RegexPermission() {
  const { t } = useUiLanguage();
  const mode = useMode();
  const wide = useMedia(WIDE);
  const request = useStore(selectRegexPermissionRequest);
  // The question belongs to the chat: on a phone it waits until the chat is open.
  const inChat = useStore((s) => s.section === "chat" && s.activeSessionId !== null && (wide || s.detail.chat));
  const busy = useStore((s) => s.dialog !== null);
  const [answered, setAnswered] = useState(false);
  const [shown, setShown] = useState<RegexPermissionRequest | null>(null);
  const open = request !== null && inChat && !busy && !answered;
  if (open && request !== shown) setShown(request);
  if (!shown) return null;

  const answer = (allow: boolean) => {
    if (!open) return;
    setAnswered(true);
    setTimeout(() => {
      void allowRegexOwners([shown.ownerId], allow);
      setAnswered(false);
    }, PAUSE_MS);
  };
  const { kind, name, count } = shown;
  const plain = !isShown("bench.regex", mode);

  return (
    <Sheet
      open={open}
      onClose={() => answer(false)}
      size="small"
      className="regex-permission"
      title={plain
        ? t("允许它的排版规则吗？", "Allow its layout rules?")
        : kind === "card"
          ? t("此角色带有正则脚本", "This character has embedded regex scripts")
          : t("此预设带有正则脚本", "This preset has embedded regex scripts")}
      footer={
        <>
          <Button onClick={() => answer(false)}>{t("不允许", "Don't allow")}</Button>
          <Button kind="primary" onClick={() => answer(true)}>{t("允许", "Allow")}</Button>
        </>
      }
    >
      <p className="regex-permission-text">
        {plain
          ? t(
              `「${name}」带有 ${count} 条规则，用来查找和替换聊天里的文字。状态栏和特别的排版多半靠它们，没有就会看到原始代码。`,
              `“${name}” comes with ${count} ${count === 1 ? "rule" : "rules"} that find and replace text in the chat. Status panels and special layouts mostly need them; without them you may see raw code.`
            )
          : t(
              `「${name}」带有 ${count} 条正则脚本，会查找和替换聊天里显示的、存下的或发给模型的文字。状态栏和排版多半靠它们。`,
              `“${name}” comes with ${count} regex ${count === 1 ? "script" : "scripts"} that find and replace text shown in the chat, stored or sent to the model. Status panels and layouts mostly rely on them.`
            )}
      </p>
      <p className="field-help">
        {plain
          ? t("以后想改：在设置里换到「完整」模式，再打开工作台的「正则」。", "To change this later, switch to Full mode in the settings and open Regex in the workbench.")
          : t("以后可以在工作台的「正则」里更改。", "You can change this later under Regex in the workbench.")}
      </p>
    </Sheet>
  );
}
