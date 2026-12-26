import { useState } from "react";
import { Copy, Download, ExternalLink, MoreHorizontal, Pencil, Trash2, Upload } from "lucide-react";
import { makeId } from "../../../db/database";
import { fetchPublicText, saveFileOnDevice } from "../../../engine/platform-http";
import { deletePromptPreset, savePromptPreset, selectPromptPresetId } from "../../../state/data";
import { importFiles } from "../../../state/library";
import { errorText, getState, notify, useStore } from "../../../state/store";
import type { PromptPreset } from "../../../types/models";
import {
  Button, confirmDelete, Disclosure, FileButton, MenuButton, promptText, Section, Select, useUiLanguage,
} from "../../../ui";
import { changePreset } from "../parts/save";

const MARINARA =
  "https://raw.githubusercontent.com/SpicyMarinara/SillyTavern-Settings/main/Chat%20Completion/Marinara's%20Spaghetti%20Recipe%20(Universal%20Preset).json";
const PLACES = [
  ["Marinara’s Spaghetti Recipe", "https://spicymarinara.github.io/"],
  ["Celia (Leafcanfly)", "https://leafcanfly.neocities.org/"],
  ["DEM V5 (Deus Ex Machina)", "https://lsennn.github.io/deus-ex-machina/"],
  ["类脑ΟΔΥΣΣΕΙΑ (Discord)", "https://discord.com/channels/1134557553011998840/1134822069222264874"],
  ["r/SillyTavernAI (Reddit)", "https://www.reddit.com/r/SillyTavernAI/"],
  ["sillytavern-preset (GitHub)", "https://github.com/topics/sillytavern-preset"],
  ["MarinaraSpaghetti (Hugging Face)", "https://huggingface.co/MarinaraSpaghetti/SillyTavern-Settings/tree/main"],
  ["Sphiratrioth (Hugging Face)", "https://huggingface.co/sphiratrioth666/SillyTavern-Presets-Sphiratrioth"],
] as const;

/** Which preset is in use, and what can be done with it. */
export function PresetBar({ preset }: { preset: PromptPreset }) {
  const { t } = useUiLanguage();
  const presets = useStore((s) => s.promptPresets);
  const [fetching, setFetching] = useState(false);

  const askName = (title: string, value: string, confirm: string) => promptText({ title, confirm, input: { value } });
  const copy = async () => {
    const name = await askName(t("新预设叫什么？", "Name of the new preset"), t(`${preset.name} 副本`, `${preset.name} copy`), t("新建", "Create"));
    if (!name) return;
    const id = makeId("preset");
    await savePromptPreset({
      ...preset, id, name: name.trim(), blocks: preset.blocks.map((b) => ({ ...b, id: makeId("pb") })), updatedAt: Date.now(),
    });
    await selectPromptPresetId(id);
  };
  const rename = async () => {
    const name = await askName(t("改名", "Rename"), preset.name, t("保存", "Save"));
    if (name) await changePreset(preset.id, () => ({ name: name.trim() }));
  };
  const save = async () => {
    const scripts = getState().regexScripts.filter((s) => s.presetId === preset.id)
      .map(({ id: _id, cardId: _card, presetId: _preset, ...script }) => script);
    const text = JSON.stringify({ ...preset, ...(scripts.length ? { regex_scripts: scripts } : {}) }, null, 2);
    const file = preset.name.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 48) || "preset";
    try {
      const { savedPath } = await saveFileOnDevice(new Blob([text], { type: "application/json" }), `${file}.json`);
      notify(t(`已导出 ${savedPath}`, `Exported ${savedPath}`));
    } catch (err) {
      notify(errorText(err));
    }
  };
  const remove = async () => {
    const sure = await confirmDelete(t(`删除预设「${preset.name}」？`, `Delete the preset “${preset.name}”?`),
      t("它带来的正则也会删除。", "The scripts that came with it go too."));
    if (sure) await deletePromptPreset(preset.id);
  };
  const fetchMarinara = async () => {
    setFetching(true);
    try {
      await importFiles([new File([await fetchPublicText(MARINARA)], "Marinara Universal.json", { type: "application/json" })]);
    } catch (err) {
      notify(t(`没有取到：${errorText(err)}。可以去官网下载后导入。`, `Not fetched: ${errorText(err)}. Download it from its page and import it.`));
    } finally {
      setFetching(false);
    }
  };

  return (
    <Section title={t("提示词预设", "Prompt preset")} about={t("决定每条消息前面写给模型的话，对所有对话生效。", "What is said to the model before every message, in all chats.")}>
      <div className="bench-ask">
        <Select
          className="prompt-select"
          label={t("提示词预设", "Prompt preset")}
          value={preset.id}
          onChange={(id) => void selectPromptPresetId(id)}
          options={presets.map((p) => ({ value: p.id, label: p.name }))}
        />
        <MenuButton
          label={t("预设的操作", "Preset actions")}
          icon={<MoreHorizontal />}
          items={[
            { label: t("另存一份", "Make a copy"), icon: <Copy />, onSelect: () => void copy() },
            { label: t("改名", "Rename"), icon: <Pencil />, onSelect: () => void rename() },
            { label: t("导出", "Export"), icon: <Download />, onSelect: () => void save() },
            presets.length > 1 && { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, separated: true, onSelect: () => void remove() },
          ]}
        />
      </div>
      <FileButton accept=".json" icon={<Upload />} className="prompt-import" onFiles={(files) => void importFiles(files)}>
        {t("导入预设", "Import a preset")}
      </FileButton>
      <Disclosure title={t("去哪里找预设", "Where to find presets")}>
        <Button size="small" busy={fetching} onClick={() => void fetchMarinara()}>
          {t("直接导入 Marinara 通用预设", "Import the Marinara preset now")}
        </Button>
        <ul className="prompt-places">
          {PLACES.map(([name, url]) => (
            <li key={url}><a href={url} target="_blank" rel="noreferrer"><span>{name}</span><ExternalLink aria-hidden /></a></li>
          ))}
        </ul>
      </Disclosure>
    </Section>
  );
}
