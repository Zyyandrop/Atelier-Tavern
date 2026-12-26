import { useDeferredValue, useMemo, useState } from "react";
import { runRegexScript } from "../../engine/st-regex";
import type { RegexScript } from "../../types/models";
import { Field, TextArea, useFieldId, useUiLanguage } from "../../ui";
import { useMacros } from "./useMacros";

/** Runs a script on what is typed here, whatever it affects and whether it is on. */
export function TestMode({ script }: { script: RegexScript }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [input, setInput] = useState("");
  const macros = useMacros();
  const latest = useDeferredValue(script);
  const text = useDeferredValue(input);
  const output = useMemo(() => runRegexScript({ ...latest, disabled: false }, text, macros), [latest, text, macros]);
  return (
    <div className="regex-test">
      <Field label={t("输入", "Input")} htmlFor={`${id}in`}>
        <TextArea id={`${id}in`} rows={4} maxRows={10} value={input} onChange={setInput} placeholder={t("在此输入……", "Type here...")} />
      </Field>
      <Field label={t("输出", "Output")} htmlFor={`${id}out`}>
        <TextArea id={`${id}out`} rows={4} maxRows={10} readOnly value={output} onChange={() => {}} placeholder={t("空", "Empty")} />
      </Field>
    </div>
  );
}
