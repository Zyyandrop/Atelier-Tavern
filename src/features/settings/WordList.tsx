import { useState } from "react";
import { X } from "lucide-react";
import { Button, Disclosure, TextInput, useUiLanguage } from "../../ui";

/** Words that can be added and taken away. Closed at first: such lists are long. */
export function WordList({ title, about, words, onChange, show = (word) => word, placeholder, fallback, empty }: {
  title: string;
  about: string;
  words: readonly string[];
  onChange: (words: string[]) => void;
  /** A word as it is read */
  show?: (word: string) => string;
  placeholder?: string;
  /** What the list was at the beginning */
  fallback?: readonly string[];
  empty: string;
}) {
  const { t } = useUiLanguage();
  const [draft, setDraft] = useState("");
  const add = () => {
    // Several at once, as one copies them from elsewhere
    const fresh = draft.split(/[,，、\n]/).map((w) => w.trim()).filter((w) => w && !words.includes(w));
    setDraft("");
    if (fresh.length) onChange([...words, ...new Set(fresh)]);
  };
  const changed = fallback && (fallback.length !== words.length || fallback.some((w) => !words.includes(w)));
  return (
    <Disclosure title={title} meta={String(words.length)} className="word-list">
      <p className="field-help">{about}</p>
      <div className="models-add">
        <TextInput
          value={draft}
          onChange={setDraft}
          aria-label={`${t("加上", "Add")}: ${title}`}
          placeholder={placeholder}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && add()}
        />
        <Button disabled={!draft.trim()} onClick={add}>{t("加上", "Add")}</Button>
      </div>
      {words.length ? (
        <ul className="words">
          {words.map((word) => (
            <li key={word} className="word">
              <span>{show(word)}</span>
              <button type="button" className="word-remove" aria-label={t(`去掉「${word}」`, `Remove “${word}”`)} onClick={() => onChange(words.filter((w) => w !== word))}>
                <X aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="field-help">{empty}</p>}
      {changed && <Button kind="plain" size="small" className="step-more" onClick={() => onChange([...fallback])}>{t("恢复默认", "Reset")}</Button>}
    </Disclosure>
  );
}
