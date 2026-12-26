import { useState, type ReactNode } from "react";
import { Square, Undo2, WandSparkles } from "lucide-react";
import { estimateTokensRough } from "../../../engine/prompt-assembler";
import {
  Button,
  confirm,
  Field,
  Note,
  Select,
  Sheet,
  TextArea,
  TextInput,
  useFieldId,
  useUiLanguage,
} from "../../../ui";
import { count, noKeyText, usageText } from "./model";
import { useRewrite } from "./useRewrite";

/** A text that lives somewhere, with the way to put it back. */
export interface EditableText {
  id: string;
  label: string;
  /** Tells the model that rewrites it what it is */
  about: string;
  text: string;
  save: (text: string) => unknown;
}

export interface TextSheetSpec {
  title: ReactNode;
  /** One text, or several to choose from */
  texts: EditableText[];
  /** Which one is open first */
  first?: string;
}

/** Opens texts in a window with room to write, and with the model to help. */
export function useTextSheet() {
  const [asked, setAsked] = useState<{ n: number; open: boolean; spec: TextSheetSpec } | null>(null);
  return {
    edit: (spec: TextSheetSpec) => setAsked((now) => ({ n: (now?.n ?? 0) + 1, open: true, spec })),
    sheet: asked && (
      <TextSheet
        key={asked.n}
        {...asked.spec}
        open={asked.open}
        onClose={() => setAsked({ ...asked, open: false })}
      />
    ),
  };
}

function TextSheet({ open, onClose, title, texts, first }: TextSheetSpec & { open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const [id, setId] = useState(first ?? texts[0]?.id ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const current = texts.find((x) => x.id === id) ?? texts[0];
  const changed = texts.filter((x) => drafts[x.id] !== undefined && drafts[x.id] !== x.text);
  const text = drafts[current.id] ?? current.text;
  const write = (next: string) => setDrafts((all) => ({ ...all, [current.id]: next }));

  const leave = async () => {
    const leaving = !changed.length || (await confirm({
      title: t("改动还没有保存", "Your changes are not saved"),
      confirm: t("不保存", "Discard"),
      cancel: t("继续写", "Keep writing"),
      danger: true,
    }));
    if (leaving) onClose();
  };
  const save = () => {
    for (const one of changed) void one.save(drafts[one.id]);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={() => void leave()}
      title={title}
      size="large"
      className="bench-text-sheet"
      footer={
        <>
          <Button onClick={() => void leave()}>{t("取消", "Cancel")}</Button>
          <Button kind="primary" disabled={!changed.length} onClick={save}>{t("保存", "Save")}</Button>
        </>
      }
    >
      <div className="bench-form">
        {texts.length > 1 && (
          <Select
            label={t("改哪一段", "Which text")}
            value={current.id}
            onChange={setId}
            options={texts.map((x) => ({
              value: x.id,
              label: changed.includes(x) ? t(`${x.label}（改过）`, `${x.label} (changed)`) : x.label,
            }))}
          />
        )}
        <Writing key={current.id} about={current.about} label={current.label} text={text} onChange={write} />
      </div>
    </Sheet>
  );
}

/** A large field with its size, and the model's help under it. */
export function Writing({ about, label, text, onChange, placeholder }: {
  about: string;
  label: string;
  text: string;
  onChange: (text: string) => void;
  placeholder?: string;
}) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [wish, setWish] = useState("");
  const ai = useRewrite(about, text, onChange);
  const wishes = [
    t("写短一点，设定和标签都留着", "Shorter, but keep every fact and tag"),
    t("多写毛色、耳朵和尾巴的小动作", "More of fur, ears and tail"),
    t("更有画面感，中文更自然", "More vivid, more natural"),
    t("说话的口吻更鲜明", "A clearer voice"),
  ];
  return (
    <>
      <div className="field">
        <TextArea
          aria-label={label}
          className="bench-writing"
          rows={10}
          maxRows={20}
          value={text}
          readOnly={ai.busy}
          placeholder={placeholder}
          onChange={onChange}
        />
        <p className="field-help figure">
          {t(`${count(text.length)} 字 · 约 ${count(estimateTokensRough(text))} tokens`,
            `${count(text.length)} characters · about ${count(estimateTokensRough(text))} tokens`)}
        </p>
      </div>
      <Field label={t("让 AI 改", "Let AI change it")} htmlFor={id}>
        <div className="bench-ask">
          <TextInput
            id={id}
            value={wish}
            disabled={ai.busy}
            placeholder={t("想怎么改？", "Your wish")}
            onChange={setWish}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void ai.run(wish);
            }}
          />
          {ai.busy
            ? <Button icon={<Square />} onClick={ai.stop}>{t("停下", "Stop")}</Button>
            : <Button icon={<WandSparkles />} disabled={!wish.trim()} onClick={() => void ai.run(wish)}>{t("改写", "Rewrite")}</Button>}
        </div>
        {!wish && !ai.busy && (
          <div className="bench-wishes">
            {wishes.map((one) => (
              <button key={one} type="button" className="bench-wish" onClick={() => setWish(one)}>{one}</button>
            ))}
          </div>
        )}
        {(ai.busy || ai.undo) && (
          <div className="bench-ai-line" role="status">
            <span className="field-help">
              {ai.busy ? t("正在改写…", "Rewriting…") : t("这是 AI 改过的，保存后才生效。", "This is the AI's version. It counts once you save.")}
              {!ai.busy && ai.usage && ` ${usageText(ai.usage)}`}
            </span>
            {ai.undo && <Button size="small" kind="plain" icon={<Undo2 />} onClick={ai.undo}>{t("换回原来的", "Undo")}</Button>}
          </div>
        )}
        {ai.failure && <Note tone="danger">{t(`没有改成：${ai.failure}`, `Not rewritten: ${ai.failure}`)}</Note>}
        {ai.needsKey && <Note tone="warn">{noKeyText()}</Note>}
      </Field>
    </>
  );
}
