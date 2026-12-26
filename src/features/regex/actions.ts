/** Everything the regex pages do to scripts, groups and regex presets. */
import { makeId } from "../../db/database";
import { saveFileOnDevice } from "../../engine/platform-http";
import { parseSillyTavernRegexJson } from "../../engine/st-preset-import";
import { toStRegexScript } from "../../engine/st-regex";
import { deleteRegexScripts, saveRegexPresets, saveRegexScripts } from "../../state/data";
import { errorText, getState, notify } from "../../state/store";
import type { RegexPreset, RegexScript } from "../../types/models";
import { confirmDelete, promptText, tr } from "../../ui";
import { applied, capture, inOrder, nextOrder, ownerOf, renumber, selectGroups, type ScriptGroup } from "./model";
import { groupName } from "./words";

const groups = (): ScriptGroup[] => selectGroups(getState());

/* Scripts */

/** Switching a script on lets its group run, as in SillyTavern. Switching off says nothing about the others. */
export const switchScripts = (scripts: readonly RegexScript[], on: boolean): Promise<void> =>
  saveRegexScripts(scripts.filter((s) => s.disabled === on).map((s) => ({ ...s, disabled: !on })), on);

export const sortGroup = (group: ScriptGroup, ids: readonly string[]): Promise<void> =>
  saveRegexScripts(renumber(inOrder(group.scripts, ids), group.scripts), false);

/** To the end of another group. */
export async function moveScripts(scripts: readonly RegexScript[], target: ScriptGroup): Promise<void> {
  const from = nextOrder(target);
  const moved = scripts
    .filter((s) => !target.scripts.some((own) => own.id === s.id))
    .map((s, i) => ({ ...s, ...ownerOf(target), order: from + i * 10 }));
  if (!moved.length) return;
  await saveRegexScripts(moved);
  const name = groupName(target, groups());
  notify(moved.length === 1
    ? tr(`已移到${name}：${moved[0].scriptName}`, `Moved to ${name}: ${moved[0].scriptName}`)
    : tr(`已把 ${moved.length} 条移到${name}`, `Moved ${moved.length} scripts to ${name}`));
}

export async function copyScript(script: RegexScript, group: ScriptGroup): Promise<void> {
  const copy = { ...script, id: makeId("rx"), scriptName: tr(`${script.scriptName}（副本）`, `${script.scriptName} (copy)`) };
  const next = group.scripts.flatMap((s) => (s.id === script.id ? [s, copy] : s));
  await saveRegexScripts(renumber(next, group.scripts), false);
}

export async function removeScripts(scripts: readonly RegexScript[]): Promise<boolean> {
  const one = scripts.length === 1;
  const sure = await confirmDelete(
    one ? tr("删除这条正则脚本？", "Delete this regex script?") : tr(`删除选中的 ${scripts.length} 条脚本？`, `Delete the ${scripts.length} selected scripts?`),
    one ? scripts[0].scriptName : tr("删除后不能恢复，可以先导出。", "This can't be undone. You can export them first.")
  );
  if (sure) await deleteRegexScripts(scripts.map((s) => s.id));
  return sure;
}

/* Files */

const fileName = (scripts: readonly RegexScript[]): string => {
  const name =
    scripts.length === 1
      ? scripts[0].scriptName.replace(/[\s.<>:"/\\|?*\x00-\x1F\x7F]/g, "_").toLowerCase()
      : new Date().toISOString().replace(/[:.]/g, "-");
  return `regex-${name}.json`;
};

/** One script as an object, several as a list: the two forms SillyTavern reads. */
export async function exportScripts(scripts: readonly RegexScript[]): Promise<void> {
  const data = scripts.length === 1 ? toStRegexScript(scripts[0]) : scripts.map(toStRegexScript);
  try {
    const file = new Blob([JSON.stringify(data, null, 4)], { type: "application/json" });
    const { savedPath } = await saveFileOnDevice(file, fileName(scripts));
    notify(tr(`已导出 ${savedPath}`, `Exported ${savedPath}`));
  } catch (err) {
    notify(tr(`导出失败：${errorText(err)}`, `Export failed: ${errorText(err)}`));
  }
}

export async function importScripts(files: readonly File[], target: ScriptGroup): Promise<void> {
  const scripts: RegexScript[] = [];
  const unread: string[] = [];
  let blocked = 0;
  for (const file of files) {
    try {
      const read = parseSillyTavernRegexJson(await file.text(), ownerOf(target), nextOrder(target) + scripts.length * 10);
      if (!read.scripts.length && !read.blockedCount) unread.push(file.name);
      scripts.push(...read.scripts);
      blocked += read.blockedCount;
    } catch {
      unread.push(file.name);
    }
  }
  // Into an empty group: nothing but what the player chose just now begins to run.
  if (scripts.length) await saveRegexScripts(scripts, !target.scripts.length);
  const name = groupName(target, groups());
  notify([
    scripts.length === 1 && tr(`已导入「${scripts[0].scriptName}」到${name}。`, `Imported “${scripts[0].scriptName}” to ${name}.`),
    scripts.length > 1 && tr(`已导入 ${scripts.length} 条到${name}。`, `Imported ${scripts.length} scripts to ${name}.`),
    blocked > 0 && tr(`拦下 ${blocked} 条把未成年词改写成成年词的脚本。`, `Blocked ${blocked} scripts that disguise minors as adults.`),
    unread.length > 0 && tr(`这些文件里没有正则脚本：${unread.join("、")}`, `No regex scripts in: ${unread.join(", ")}`),
  ].filter(Boolean).join(tr("", " ")));
}

/* Regex presets */

const presets = (): RegexPreset[] => getState().settings?.regexPresets ?? [];

export async function createPreset(): Promise<void> {
  const name = await promptText({
    title: tr("新的正则预设", "New regex preset"),
    text: tr("记住现在启用了哪些脚本，以及它们的顺序。", "Remembers which scripts are on now, and their order."),
    confirm: tr("保存", "Save"),
    input: { placeholder: tr("预设名称", "Name of the preset") },
  });
  if (!name) return;
  const preset = { id: makeId("rxp"), name: name.trim(), ...capture(groups()) };
  await saveRegexPresets([...presets(), preset], preset.id);
}

export async function updatePreset(preset: RegexPreset): Promise<void> {
  const next = { ...preset, ...capture(groups(), preset) };
  await saveRegexPresets(presets().map((p) => (p.id === preset.id ? next : p)), preset.id);
  notify(tr(`已更新正则预设「${preset.name}」`, `Updated the regex preset “${preset.name}”`));
}

export async function applyPreset(preset: RegexPreset): Promise<void> {
  await saveRegexScripts(applied(preset, groups()), false);
  await saveRegexPresets(presets(), preset.id);
}

/** Afterwards the first of the others is used, as in SillyTavern. */
export async function deletePreset(preset: RegexPreset): Promise<void> {
  const rest = presets().filter((p) => p.id !== preset.id);
  const next = rest[0];
  const sure = await confirmDelete(
    tr(`删除正则预设「${preset.name}」？`, `Delete the regex preset “${preset.name}”?`),
    next
      ? tr(`脚本不会删除。之后改用「${next.name}」。`, `No script is deleted. “${next.name}” is used from then on.`)
      : tr("脚本不会删除，开关也保持现在的样子。", "No script is deleted, and all stay on or off as they are.")
  );
  if (!sure) return;
  await saveRegexPresets(rest, next?.id);
  if (next) await applyPreset(next);
}
