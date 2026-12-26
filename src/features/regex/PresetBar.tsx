/** Regex presets: sets of scripts that are on. After `RegexPresetManager` in SillyTavern's `regex/index.js`. */
import { useState } from "react";
import { FilePlus2, RefreshCw, Save, Trash2 } from "lucide-react";
import { useStore } from "../../state/store";
import type { RegexPreset } from "../../types/models";
import { Button, IconButton, Section, Select, Sheet, useUiLanguage } from "../../ui";
import { applyPreset, createPreset, deletePreset, updatePreset } from "./actions";
import { differs, type ScriptGroup } from "./model";

const NONE: RegexPreset[] = [];

export function PresetBar({ groups }: { groups: readonly ScriptGroup[] }) {
  const { t } = useUiLanguage();
  const presets = useStore((s) => s.settings?.regexPresets ?? NONE);
  const activeId = useStore((s) => s.settings?.activeRegexPresetId);
  const active = presets.find((p) => p.id === activeId);
  const unsaved = active !== undefined && differs(active, groups);
  const [next, setNext] = useState<RegexPreset | null>(null);

  const choose = (id: string) => {
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    if (unsaved) setNext(preset);
    else void applyPreset(preset);
  };
  const leave = async (save: boolean) => {
    const target = next;
    setNext(null);
    if (save && active) await updatePreset(active);
    if (target) await applyPreset(target);
  };

  return (
    <Section
      className="regex-presets"
      title={t("正则预设", "Regex Presets")}
      about={t("保存几组启用的脚本，随时切换。", "Save and switch between groups of enabled regex scripts.")}
    >
      <div className="regex-preset-line">
        <Select
          label={t("正则预设", "Regex Presets")}
          value={active?.id ?? ""}
          options={[
            ...(active ? [] : [{ value: "", label: presets.length ? t("未选择", "None selected") : t("没有保存的预设", "No presets saved") }]),
            ...presets.map((p) => ({ value: p.id, label: p.name })),
          ]}
          onChange={choose}
        />
        <span className="regex-buttons">
          <IconButton size="small" label={t("新建正则预设", "Create a new regex preset")} onClick={() => void createPreset()}>
            <FilePlus2 />
          </IconButton>
          <IconButton size="small" label={t("更新当前预设", "Update existing regex preset")} disabled={!active}
            onClick={() => active && void updatePreset(active)}>
            <Save />
          </IconButton>
          <IconButton size="small" label={t("重新应用当前预设", "Re-apply current preset")} disabled={!active}
            onClick={() => active && void applyPreset(active)}>
            <RefreshCw />
          </IconButton>
          <IconButton size="small" label={t("删除当前预设", "Delete current preset")} disabled={!active}
            onClick={() => active && void deletePreset(active)}>
            <Trash2 />
          </IconButton>
        </span>
      </div>
      {unsaved && (
        <p className="field-help regex-unsaved">
          {t("启用的脚本和预设里存的不一样，还没有更新。", "The enabled scripts differ from the saved preset.")}
        </p>
      )}
      <Sheet
        open={next !== null}
        onClose={() => setNext(null)}
        title={t(`「${active?.name}」有未保存的更改`, `You have unsaved changes to “${active?.name}”`)}
        size="small"
        footer={
          <>
            <Button onClick={() => void leave(false)}>{t("放弃更改", "Discard Changes")}</Button>
            <Button kind="primary" onClick={() => void leave(true)}>{t("保存更改", "Save Changes")}</Button>
          </>
        }
      >
        <p className="sheet-text">{t("切换之前要保存吗？", "Do you want to save them before switching?")}</p>
      </Sheet>
    </Section>
  );
}
