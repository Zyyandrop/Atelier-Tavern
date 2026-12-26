import { useState } from "react";
import { Field, Tag, TextInput, useFieldId, useUiLanguage } from "../../../ui";

/** The keywords of an entry, one tag each. A pattern may hold commas, so it is not split. */
export function Keys({ keys, isPattern, onChange }: {
  keys: string[];
  isPattern: boolean;
  onChange: (keys: string[]) => void;
}) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [text, setText] = useState("");

  const take = (typed: string) => {
    const found = isPattern || typed.trim().startsWith("/") ? [typed] : typed.split(/[,，、;；\n]/);
    const fresh = [...new Set(found.map((key) => key.trim()))].filter((key) => key && !keys.includes(key));
    setText("");
    if (fresh.length) onChange([...keys, ...fresh]);
  };

  return (
    <Field
      label={isPattern ? t("触发词（正则）", "Keywords (patterns)") : t("触发词", "Keywords")}
      htmlFor={id}
      help={t("聊到其中任何一个就带上这一条。", "The entry is sent when one of them comes up.")}
    >
      {keys.length > 0 && (
        <div className="bench-tags lore-keys">
          {keys.map((key) => <Tag key={key} onRemove={() => onChange(keys.filter((one) => one !== key))}>{key}</Tag>)}
        </div>
      )}
      <TextInput
        id={id}
        value={text}
        mono={isPattern}
        placeholder={t("写一个，按回车", "Type one, press Enter")}
        enterKeyHint="done"
        onChange={(next) => (/[,，、;；\n]$/.test(next) && !isPattern && !next.startsWith("/") ? take(next) : setText(next))}
        onBlur={() => text.trim() && take(text)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") {
            e.preventDefault();
            take(text);
          } else if (e.key === "Backspace" && !text && keys.length) {
            onChange(keys.slice(0, -1));
          }
        }}
      />
    </Field>
  );
}
