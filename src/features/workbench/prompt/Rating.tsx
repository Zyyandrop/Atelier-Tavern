import { ClipboardPaste, Upload } from "lucide-react";
import { changeContentRating, updateSettings } from "../../../state/data";
import { selectSettings } from "../../../state/selectors";
import { notify, useStore } from "../../../state/store";
import { Button, Choices, Disclosure, FileButton, Note, Section, Switch, useUiLanguage } from "../../../ui";
import { SavedField } from "../parts/SavedField";
import { RATINGS } from "./words";

/** How far a story may go, and the player's own rule in its place. */
export function Rating({ isRaw }: { isRaw: boolean }) {
  const { t } = useUiLanguage();
  const { contentRating, useCustomRatingDirective: isCustom, customRatingDirective: rule } = useStore(selectSettings);
  const use = (text: string) => {
    if (!text.trim()) return notify(t("里面没有文字。", "There is no text in it."));
    void updateSettings({ useCustomRatingDirective: true, customRatingDirective: text.trim() });
  };
  const paste = () =>
    navigator.clipboard.readText().then(use, () => notify(t("读不到剪贴板，请直接粘贴到下面。", "Can't read the clipboard. Paste into the field below.")));

  return (
    <Section title={t("分级", "Rating")} about={t("对话、润色和工坊一起生效。", "For chats, polishing and the workshop alike.")}>
      {(isCustom || isRaw) && (
        <Note tone="warn">
          {isCustom
            ? t("对话里现在用的是下面你自己的规则，选哪一档只影响润色和工坊。", "Chats follow your own rule below. The choice here only counts for polishing and the workshop.")
            : t("预设原样发送，对话里不加分级。选哪一档只影响润色和工坊。", "The preset is sent as it is, without a rating. The choice here only counts for polishing and the workshop.")}
        </Note>
      )}
      <Choices
        label={t("分级", "Rating")}
        value={contentRating}
        onChange={(rating) => void changeContentRating(rating)}
        options={RATINGS.map(({ value, label, help }) => ({ value, label: label(), help: help() }))}
      />
      <Disclosure title={t("用自己的规则", "Use your own rule")} meta={isCustom ? t("开着", "On") : undefined} defaultOpen={isCustom}>
        <div className="bench-form">
          <Switch
            checked={isCustom}
            onChange={(useCustomRatingDirective) => void updateSettings({ useCustomRatingDirective })}
            label={t("代替上面的分级", "In place of the rating")}
            help={isCustom && !rule.trim()
              ? t("现在是空的，所以什么规则都不发送。", "It is empty now, so no rule is sent at all.")
              : t("只发送下面这段。对未成年人的保护始终有效。", "Only the text below is sent. The protection of minors always stays.")}
          />
          <SavedField label={t("规则", "Rule")} rows={4} maxRows={14} value={rule}
            placeholder={t("写给模型看的规则", "The rule, as the model will read it")}
            save={(customRatingDirective) => updateSettings({ customRatingDirective })} />
          <div className="bench-row-actions">
            <FileButton size="small" accept=".txt,.md,.json" icon={<Upload />} onFiles={([file]) => void file.text().then(use)}>
              {t("从文件", "From a file")}
            </FileButton>
            <Button size="small" icon={<ClipboardPaste />} onClick={() => void paste()}>{t("粘贴", "Paste")}</Button>
            {rule.trim() && (
              <Button size="small" kind="plain" className="bench-delete" onClick={() => void updateSettings({ customRatingDirective: "" })}>
                {t("清空", "Clear")}
              </Button>
            )}
          </div>
        </div>
      </Disclosure>
    </Section>
  );
}
