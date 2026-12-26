import { Check, Minus } from "lucide-react";
import { checkResponseFormat } from "../../engine/card-polisher";
import { FURRYBAR_MASTER_BLUEPRINT_PROMPT } from "../../engine/furrybar-blueprint";
import type { CharacterCard } from "../../types/models";
import { cx, Disclosure, Section, useUiLanguage } from "../../ui";

/** Which parts of the four-part protocol this card has. */
export function Blueprint({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const has = checkResponseFormat(card.responseFormat);
  const rows: Array<[boolean, string]> = [
    [has.comment, t("隐藏的推演块 <!-- -->", "Hidden planning block <!-- -->")],
    [has.status, t("状态栏 <small> 或 <hidden_state>", "Status panel <small> or <hidden_state>")],
    [has.selfCheck, t("自检：兽形、分镜或知情边界", "Self check: animal form, shots or who knows what")],
    [has.choices, t("行动选项", "Choices of action")],
    [has.longEnough, t("写得够细，至少 300 字", "Enough detail, at least 300 characters")],
    [Boolean(card.freeModeRules.trim()), t("自由行动的规则", "Rules for free play")],
    [Boolean(card.postHistoryInstructions.trim()), t("对话最后的提醒", "A reminder at the end of the chat")],
  ];
  const done = rows.filter(([ok]) => ok).length;
  return (
    <Section
      className="studio-blueprint"
      title={t("蓝图检查", "Blueprint check")}
      about={t(`四段式长篇卡的骨架，齐了 ${done}/${rows.length}。缺的可以在「润色」里用模板补上。`, `The frame of a long four-part card: ${done} of ${rows.length}. “Polish” can fill in the rest from a template.`)}
    >
      <ul className="studio-checks">
        {rows.map(([ok, label]) => (
          <li key={label} className={cx("studio-check", ok && "is-ok")}>
            {ok ? <Check aria-hidden /> : <Minus aria-hidden />}
            <span>{label}</span>
            <span className="row-meta">{ok ? t("有", "Yes") : t("缺", "Missing")}</span>
          </li>
        ))}
      </ul>
      <Disclosure title={t("内置范本", "Built-in reference")} className="studio-more">
        <pre className="studio-reference">{FURRYBAR_MASTER_BLUEPRINT_PROMPT}</pre>
      </Disclosure>
    </Section>
  );
}
