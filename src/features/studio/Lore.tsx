import { useState } from "react";
import { BookPlus, ClipboardPaste, Trash2 } from "lucide-react";
import { makeId } from "../../db/database";
import { clearCardLorebooks, deleteLorebook, saveLorebooks } from "../../state/data";
import type { CharacterCard, LorebookEntry, LorebookPosition } from "../../types/models";
import { Button, confirmDelete, Disclosure, Empty, Field, NumberInput, Segmented, Select, Switch, useUiLanguage } from "../../ui";
import { editEntry, enqueue } from "./edits";
import { entryExample } from "./examples";
import { Line, Words, Writing } from "./fields";
import { FoldTitle } from "./Opening";
import { PasteLore } from "./PasteLore";
import { firstLine, sizeOf } from "./text";

const newEntry = (cardId: string, order: number): LorebookEntry => ({
  id: makeId("lb"), cardId, title: "", content: "", mode: "keyword", keys: [], useRegex: false, caseSensitive: false,
  scanDepth: 4, order, position: "before_char", depth: 2, role: "system", sticky: 0, cooldown: 0, enabled: true, updatedAt: Date.now(),
});

export function Lore({ card, entries }: { card: CharacterCard; entries: LorebookEntry[] }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);

  const add = () => {
    const entry = newEntry(card.id, entries.length ? Math.min(...entries.map((e) => e.order)) - 1 : 100);
    setOpen(entry.id);
    void enqueue(() => saveLorebooks([entry]));
  };
  const clear = async () => {
    const yes = await confirmDelete(
      t(`删除全部 ${entries.length} 条？`, `Delete all ${entries.length} entries?`),
      t("只删这张卡的世界书，找不回来。", "Only the lorebook of this card, and for good.")
    );
    if (yes) await enqueue(() => clearCardLorebooks(card.id));
  };
  const when = (entry: LorebookEntry) =>
    !entry.enabled ? t("停用", "Off")
      : entry.mode === "constant" ? t("一直在", "Always")
        : entry.keys.length ? undefined : t("缺触发词", "No trigger words");

  const actions = (
    <>
      <Button icon={<BookPlus />} onClick={add}>{t("加一条", "Add an entry")}</Button>
      <Button icon={<ClipboardPaste />} onClick={() => setPasting(true)}>{t("粘贴很多条", "Paste many")}</Button>
    </>
  );
  return (
    <>
      {entries.length ? (
        <>
          <div className="studio-folds">
            {entries.map((entry) => (
              <Disclosure
                key={entry.id}
                className={entry.enabled ? "studio-fold" : "studio-fold is-off"}
                open={open === entry.id}
                onToggle={(on) => setOpen(on ? entry.id : null)}
                title={
                  <FoldTitle
                    title={entry.title || t("还没有名字", "No name yet")}
                    text={open === entry.id ? "" : entry.mode === "keyword" && entry.keys.length ? entry.keys.join(t("、", ", ")) : firstLine(entry.content)}
                  />
                }
                meta={when(entry) ?? sizeOf(entry.content)}
              >
                <EntryEditor entry={entry} />
              </Disclosure>
            ))}
          </div>
          <div className="studio-add">
            {actions}
            <Button kind="plain" className="studio-delete" onClick={() => void clear()}>{t("全部删除", "Delete all")}</Button>
          </div>
        </>
      ) : (
        <Empty
          title={t("世界书还是空的", "The lorebook is empty")}
          text={t("人名、地名、旧事各写一条。对话提到它时模型才会读到，所以可以写很多，不会每轮都花钱。", "One entry for each name, place or old story. The model reads it only when the chat mentions it, so you can write a lot without paying for it in every round.")}
        >
          {actions}
        </Empty>
      )}
      <PasteLore cardId={card.id} open={pasting} onClose={() => setPasting(false)} />
    </>
  );
}

function EntryEditor({ entry }: { entry: LorebookEntry }) {
  const { t } = useUiLanguage();
  const example = entryExample();
  const set = (change: Partial<LorebookEntry>) => void editEntry(entry.id, change);
  const remove = async () => {
    if ((entry.title || entry.content) && !(await confirmDelete(t(`删除「${entry.title}」？`, `Delete “${entry.title}”?`)))) return;
    await enqueue(() => deleteLorebook(entry.id));
  };
  const count = (key: "order" | "scanDepth" | "depth" | "sticky" | "cooldown", label: string, help: string, min = 0, max?: number) => (
    <label className="studio-count">
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        <span className="field-help">{help}</span>
      </span>
      <NumberInput value={entry[key]} min={min} max={max} step={1} onChange={(n) => n !== null && set({ [key]: Math.round(n) })} />
    </label>
  );
  return (
    <div className="studio-stack">
      <Line label={t("名字", "Name")} value={entry.title} save={(title) => set({ title })} example={example.title} autoFocus={!entry.title} />
      <Field label={t("什么时候告诉模型", "When the model is told")}>
        <Segmented
          label={t("什么时候告诉模型", "When the model is told")}
          value={entry.mode}
          onChange={(mode) => set({ mode })}
          options={[{ value: "keyword", label: t("提到的时候", "When mentioned") }, { value: "constant", label: t("一直", "Always") }]}
        />
      </Field>
      {entry.mode === "keyword" && (
        <Words label={t("触发词", "Trigger words")} words={entry.keys} whole={entry.useRegex} save={(keys) => set({ keys })} example={example.keys}
          help={t("最近的对话里出现任何一个就算。用逗号或回车分开。", "Any one of them in the latest messages is enough. Separate them with a comma or Enter.")} />
      )}
      <Writing label={t("内容", "Content")} value={entry.content} save={(content) => set({ content })} example={example.content} rows={4} />
      <Disclosure title={t("位置和次数", "Place and timing")} className="studio-more">
        <div className="studio-counts">
          <Field label={t("放在哪里", "Where it goes")}>
            <Select<LorebookPosition>
              label={t("放在哪里", "Where it goes")}
              value={entry.position}
              onChange={(position) => set({ position })}
              options={[
                { value: "before_char", label: t("角色设定前面", "Before the character") },
                { value: "after_char", label: t("角色设定后面", "After the character") },
                { value: "at_depth", label: t("最近的对话中间", "Among the latest messages") },
              ]}
            />
          </Field>
          {entry.position === "at_depth" && count("depth", t("倒数第几条之前", "Messages from the end"), t("0 是最后面", "0 is the very end"), 0, 20)}
          {count("order", t("先后", "Order"), t("大的排在前面", "The higher ones come first"), -9999, 9999)}
          {entry.mode === "keyword" && (
            <>
              {count("scanDepth", t("看最近几条", "Messages looked at"), t("在这几条里找触发词", "Where trigger words are looked for"), 1, 30)}
              {count("sticky", t("触发后留几轮", "Rounds it stays"), t("0 是只留这一轮", "0 is this round only"))}
              {count("cooldown", t("之后歇几轮", "Rounds it rests"), t("歇着的时候不会再触发", "It is not called while it rests"))}
              <Switch checked={entry.caseSensitive} onChange={(caseSensitive) => set({ caseSensitive })} label={t("区分大小写", "Match case")} />
              <Switch checked={entry.useRegex} onChange={(useRegex) => set({ useRegex })} label={t("触发词是正则", "Trigger words are patterns")} />
            </>
          )}
        </div>
      </Disclosure>
      <div className="studio-fold-foot">
        <Button size="small" onClick={() => set({ enabled: !entry.enabled })}>{entry.enabled ? t("先停用", "Switch off") : t("启用", "Switch on")}</Button>
        <Button kind="plain" size="small" icon={<Trash2 />} className="studio-delete" onClick={() => void remove()}>{t("删除", "Delete")}</Button>
      </div>
    </div>
  );
}
