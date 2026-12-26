import { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { makeId } from "../../db/database";
import { DEFAULT_MODEL_PRICE_TABLE } from "../../engine/billing";
import { updateSettings } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ModelPriceEntry } from "../../types/models";
import { Button, confirm, confirmDelete, Field, List, NumberInput, Row, Section, Sheet, TextInput, useFieldId, useUiLanguage } from "../../ui";

const EMPTY: Omit<ModelPriceEntry, "id"> = { pattern: "", label: "", inputPerM: 0, cacheReadPerM: 0, cacheWritePerM: 0, outputPerM: 0 };

/** One price, in dollars for a million tokens. */
function PriceForm({ entry, onChange }: { entry: ModelPriceEntry; onChange: (patch: Partial<ModelPriceEntry>) => void }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const number = (key: "inputPerM" | "outputPerM" | "cacheReadPerM" | "cacheWritePerM", label: string) => (
    <Field label={label} htmlFor={`${id}-${key}`}>
      <NumberInput id={`${id}-${key}`} value={entry[key]} min={0} step={0.01} onChange={(value) => onChange({ [key]: value ?? 0 })} />
    </Field>
  );
  return (
    <div className="settings-fields">
      <Field label={t("名字", "Name")} htmlFor={`${id}-label`}>
        <TextInput id={`${id}-label`} value={entry.label} onChange={(label) => onChange({ label })} />
      </Field>
      <Field label={t("模型 ID 里包含", "Part of the model ID")} htmlFor={`${id}-pattern`}>
        <TextInput id={`${id}-pattern`} mono value={entry.pattern} onChange={(pattern) => onChange({ pattern })} placeholder="claude-sonnet" />
      </Field>
      <div className="models-pair">
        {number("inputPerM", t("输入", "Input"))}
        {number("outputPerM", t("输出", "Output"))}
        {number("cacheReadPerM", t("读缓存", "Cache read"))}
        {number("cacheWritePerM", t("写缓存", "Cache write"))}
      </div>
    </div>
  );
}

export function PriceTable() {
  const { t } = useUiLanguage();
  const { modelPriceTable: table } = useStore(selectSettings);
  const [entry, setEntry] = useState<ModelPriceEntry | null>(null);
  const [open, setOpen] = useState(false);
  const known = entry !== null && table.some((e) => e.id === entry.id);
  const edit = (next: ModelPriceEntry) => {
    setEntry(next);
    setOpen(true);
  };
  const save = () => {
    if (!entry) return;
    const clean = { ...entry, pattern: entry.pattern.trim(), label: entry.label.trim() || entry.pattern.trim() };
    // A new price stands first: its pattern may be part of one that is there already.
    void updateSettings({ modelPriceTable: known ? table.map((e) => (e.id === clean.id ? clean : e)) : [clean, ...table] });
    setOpen(false);
  };
  const remove = async () => {
    if (!entry || !(await confirmDelete(t(`删除「${entry.label}」的价格？`, `Delete the price of “${entry.label}”?`)))) return;
    void updateSettings({ modelPriceTable: table.filter((e) => e.id !== entry.id) });
    setOpen(false);
  };
  const reset = async () => {
    const sure = await confirm({
      title: t("恢复默认价格表？", "Reset the price table?"),
      text: t("你改过和加上的价格都会丢掉。", "Prices you changed or added are lost."),
      confirm: t("恢复", "Reset"),
      danger: true,
    });
    if (sure) void updateSettings({ modelPriceTable: DEFAULT_MODEL_PRICE_TABLE });
  };
  return (
    <Section
      title={t("价格表", "Price table")}
      about={t("服务不报价钱时，用它来估算。美元，每一百万 token：输入 / 输出。", "For estimates when a service tells no price. Dollars for a million tokens: input / output.")}
      className="prices"
    >
      <List label={t("价格表", "Price table")}>
        {table.map((e) => (
          <Row key={e.id} title={e.label} text={<span className="mono">{e.pattern}</span>} meta={`${e.inputPerM} / ${e.outputPerM}`} onClick={() => edit(e)} />
        ))}
      </List>
      <div className="settings-actions">
        <Button icon={<Plus />} onClick={() => edit({ ...EMPTY, id: makeId("price") })}>{t("加一个价格", "Add a price")}</Button>
        <Button kind="plain" icon={<RotateCcw />} onClick={() => void reset()}>{t("恢复默认", "Reset")}</Button>
      </div>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={known ? t("改价格", "Change the price") : t("新的价格", "New price")}
        size="small"
        footer={
          <>
            {known && <Button icon={<Trash2 />} onClick={() => void remove()}>{t("删除", "Delete")}</Button>}
            <Button kind="primary" disabled={!entry?.pattern.trim()} onClick={save}>{t("保存", "Save")}</Button>
          </>
        }
      >
        {/* Two fields may answer in one moment, so each change is laid over the latest. */}
        {entry && <PriceForm key={entry.id} entry={entry} onChange={(patch) => setEntry((now) => now && { ...now, ...patch })} />}
      </Sheet>
    </Section>
  );
}
