import { Play } from "lucide-react";
import type { RegexPlacement } from "../../engine/st-regex";
import { Button, Field, Select, TextArea, useFieldId, useUiLanguage } from "../../ui";
import { PLACEMENTS } from "./words";

export function DebuggerInput({ input, onInput, placement, onPlacement, onLastReply, onRun }: {
  input: string;
  onInput: (text: string) => void;
  placement: RegexPlacement;
  onPlacement: (placement: RegexPlacement) => void;
  onLastReply: () => void;
  onRun: () => void;
}) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  return (
    <div className="regex-debug-input">
      <Field
        label={t("原始输入", "Raw Input")}
        htmlFor={id}
        action={<button type="button" className="regex-link" onClick={onLastReply}>{t("填入最近一条回复", "Use the last reply")}</button>}
      >
        <TextArea id={id} rows={5} maxRows={12} value={input} onChange={onInput} />
      </Field>
      <div className="regex-debug-run">
        <Select
          label={t("把输入当作", "Treat the input as")}
          value={String(placement)}
          options={PLACEMENTS.map((p) => ({ value: String(p.id), label: t(`当作${p.name()}`, `As ${p.name()}`) }))}
          onChange={(value) => onPlacement(Number(value) as RegexPlacement)}
        />
        <Button kind="primary" icon={<Play />} disabled={!input} onClick={onRun}>{t("运行测试", "Run Test")}</Button>
      </div>
    </div>
  );
}
