import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { cx, Field, TextArea, TextInput, useFieldId, useUiLanguage } from "../../ui";
import { useText } from "./edits";
import { lengthOf, sizeOf } from "./text";

/** From here on a text costs noticeably more in every round. */
const LONG = 6000;

interface WritingProps {
  label: ReactNode;
  value: string;
  save: (value: string) => void;
  example?: string;
  help?: ReactNode;
  rows?: number;
  /** Set in the letters of the story */
  prose?: boolean;
  mono?: boolean;
  action?: ReactNode;
  autoFocus?: boolean;
}

/** A text that saves itself, with its length and an example to start from. */
export function Writing({ label, value, save, example, help, rows = 4, prose, mono, action, autoFocus }: WritingProps) {
  const id = useFieldId();
  const { t } = useUiLanguage();
  const text = useText(value, save);
  const size = sizeOf(text.value);
  return (
    <Field
      label={label}
      htmlFor={id}
      action={<span className="studio-field-end">{action}{size && <span className="studio-size">{size}</span>}</span>}
      help={lengthOf(text.value) > LONG
        ? t("很长。每一轮都会整段发给模型，费用会明显变高。", "Very long. All of it is sent in every round, which costs noticeably more.")
        : help}
    >
      <TextArea
        {...text}
        id={id}
        rows={rows}
        maxRows={60}
        mono={mono}
        autoFocus={autoFocus}
        placeholder={example}
        className={cx("studio-writing", prose && "studio-prose")}
      />
    </Field>
  );
}

/** One line that saves itself. */
export function Line({ label, value, save, example, help, autoFocus }: {
  label: ReactNode;
  value: string;
  save: (value: string) => void;
  example?: string;
  help?: ReactNode;
  autoFocus?: boolean;
}) {
  const id = useFieldId();
  const text = useText(value, save);
  return (
    <Field label={label} htmlFor={id} help={help}>
      <TextInput {...text} id={id} placeholder={example} autoFocus={autoFocus} />
    </Field>
  );
}

/** Words one after the other: tags, or what calls an entry of the lorebook. */
export function Words({ label, words, save, example, help, whole }: {
  label: string;
  words: readonly string[];
  save: (words: string[]) => void;
  example?: string;
  help?: ReactNode;
  /** A comma is part of a word: patterns */
  whole?: boolean;
}) {
  const id = useFieldId();
  const { t } = useUiLanguage();
  const [typed, setTyped] = useState("");
  const add = (text: string) => {
    const next = (whole ? [text] : text.split(/[,，\n]/)).map((word) => word.trim().replace(/^#+/, "")).filter(Boolean);
    setTyped("");
    const fresh = [...new Set(next)].filter((word) => !words.some((w) => w.toLowerCase() === word.toLowerCase()));
    if (fresh.length) save([...words, ...fresh]);
  };
  return (
    <Field label={label} htmlFor={id} help={help}>
      <div className="studio-words">
        {words.map((word) => (
          <button
            key={word}
            type="button"
            className="studio-word"
            title={t(`去掉「${word}」`, `Remove “${word}”`)}
            aria-label={t(`去掉「${word}」`, `Remove “${word}”`)}
            onClick={() => save(words.filter((w) => w !== word))}
          >
            <span>{word}</span>
            <X aria-hidden />
          </button>
        ))}
        <TextInput
          id={id}
          className="studio-word-input"
          value={typed}
          enterKeyHint="done"
          placeholder={words.length ? t("再加一个", "Add another") : example}
          onChange={(text) => (!whole && /[,，\n]/.test(text) ? add(text) : setTyped(text))}
          onBlur={() => add(typed)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              add(typed);
            } else if (e.key === "Backspace" && !typed && words.length) save(words.slice(0, -1));
          }}
        />
      </div>
    </Field>
  );
}
