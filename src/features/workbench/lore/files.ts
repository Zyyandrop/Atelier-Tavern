import { parseBulkLorebookText } from "../../../engine/lorebook-import";
import { saveFileOnDevice } from "../../../engine/platform-http";
import { parseSillyTavernLorebookJson } from "../../../engine/st-preset-import";
import { saveLorebooks } from "../../../state/data";
import { errorText, notify } from "../../../state/store";
import type { LorebookEntry } from "../../../types/models";
import { tr } from "../../../ui";

const POSITION = { before_char: 0, after_char: 1, at_depth: 4 } as const;
const ROLE = { system: 0, user: 1, assistant: 2 } as const;

/** Reads SillyTavern world info, lists as JSON, or text with one entry per line or heading. */
function read(text: string, cardId: string | null): { entries: LorebookEntry[]; skipped: number } {
  if (/^\s*\{/.test(text)) return parseSillyTavernLorebookJson(text, cardId);
  return { entries: parseBulkLorebookText(text, cardId), skipped: 0 };
}

export async function importLorebook(file: File, cardId: string | null): Promise<void> {
  try {
    const { entries, skipped } = read(await file.text(), cardId);
    if (!entries.length) throw new Error(tr("里面没有世界书条目", "There are no entries in it"));
    await saveLorebooks(entries);
    notify(tr(
      `已导入 ${entries.length} 条世界书${skipped ? `，跳过 ${skipped} 条空的` : ""}。`,
      `Imported ${entries.length} entries${skipped ? `, skipped ${skipped} empty ones` : ""}.`
    ));
  } catch (err) {
    notify(tr(`没有导入成：${errorText(err)}`, `Not imported: ${errorText(err)}`));
  }
}

/** Writes SillyTavern world info, which this app and others can read. */
export async function exportLorebook(entries: readonly LorebookEntry[], name: string): Promise<void> {
  const rows = entries.map((entry, uid) => [uid, {
    uid,
    comment: entry.title,
    key: entry.keys,
    keysecondary: [],
    content: entry.content,
    constant: entry.mode === "constant",
    selective: false,
    disable: !entry.enabled,
    order: entry.order,
    position: POSITION[entry.position],
    depth: entry.depth,
    role: ROLE[entry.role],
    scanDepth: entry.scanDepth,
    caseSensitive: entry.caseSensitive,
    use_regex: entry.useRegex,
    sticky: entry.sticky,
    cooldown: entry.cooldown,
  }]);
  const text = JSON.stringify({ name, entries: Object.fromEntries(rows) }, null, 2);
  try {
    const { savedPath } = await saveFileOnDevice(new Blob([text], { type: "application/json" }), `${name}.json`);
    notify(tr(`已导出 ${savedPath}`, `Exported ${savedPath}`));
  } catch (err) {
    notify(errorText(err));
  }
}
