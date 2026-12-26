import { db } from "../db/database";
import { isSealedCard } from "../engine/card-crypto";
import {
  exportCardAsCharxBlob,
  exportCardAsJsonBlob,
  exportCardAsPngBlob,
  importCardFile,
  importCardFromBinary,
  type ImportedCardBundle,
} from "../engine/card-io";
import {
  downloadCardFromDirectUrl,
  downloadDiscoverCardBinary,
  saveFileOnDevice,
} from "../engine/platform-http";
import {
  detectSillyTavernJsonKind,
  parseSillyTavernLorebookJson,
  parseSillyTavernPresetJson,
  parseSillyTavernRegexJson,
} from "../engine/st-preset-import";
import { buildWorkshopExportTags } from "../engine/workshop-tags";
import type {
  CardExportProtectionOptions,
  CharacterCard,
  DiscoverCardItem,
  LorebookEntry,
} from "../types/models";
import { tr } from "../ui/language";
import { reloadAll, selectPromptPresetId } from "./data";
import { startSession } from "./sessions";
import { errorText, getState, notify, setState } from "./store";

/** Larger files are never settings: they go straight to the card reader. */
const MAX_JSON_BYTES = 15 * 1024 * 1024;

const guardNote = (count: number | undefined): string =>
  count
    ? tr(`；拦下 ${count} 条把未成年词改写成成年的正则`, `; blocked ${count} scripts that disguise minors as adults`)
    : "";

/**
 * Imports a preset, scripts or a lorebook. Null when the text is none of them.
 * The content decides, not the name: some apps rename files on the way.
 */
async function importJson(text: string, filename: string): Promise<string | null> {
  switch (detectSillyTavernJsonKind(text)) {
    case "preset": {
      const { preset, enabledBlocks, bundledRegexScripts = [], blockedRegexCount, recommendedSampler: sampler, warnings } =
        parseSillyTavernPresetJson(text, filename);
      await db.transaction("rw", [db.promptPresets, db.regexScripts], async () => {
        await db.promptPresets.put(preset);
        await db.regexScripts.bulkPut(bundledRegexScripts);
      });
      await selectPromptPresetId(preset.id);
      const scripts = bundledRegexScripts.length;
      return tr(
        `已导入预设「${preset.name}」，启用 ${enabledBlocks}/${preset.blocks.length} 个模块${scripts ? `，带 ${scripts} 条正则` : ""}`,
        `Imported preset “${preset.name}” with ${enabledBlocks}/${preset.blocks.length} blocks on${scripts ? ` and ${scripts} scripts` : ""}`
      )
        + (sampler?.temperature === undefined ? "" : tr(`，建议温度 ${sampler.temperature}`, `; suggested temperature ${sampler.temperature}`))
        + (sampler?.topP === undefined ? "" : tr(`，建议 Top P ${sampler.topP}`, `; suggested top P ${sampler.topP}`))
        + (warnings[0] ? tr(`。${warnings[0]}`, `. ${warnings[0]}`) : "")
        + guardNote(blockedRegexCount);
    }
    case "regex": {
      const { scripts, skipped, blockedCount } = parseSillyTavernRegexJson(
        text, {}, getState().regexScripts.length * 10
      );
      await db.regexScripts.bulkPut(scripts);
      return tr(`已导入 ${scripts.length} 条全局正则`, `Imported ${scripts.length} global scripts`)
        + (skipped ? tr(`，跳过 ${skipped} 条无效的`, `, skipped ${skipped} invalid ones`) : "")
        + guardNote(blockedCount);
    }
    case "lorebook": {
      const { entries, skipped } = parseSillyTavernLorebookJson(text, null);
      await db.lorebooks.bulkPut(entries);
      return tr(`已导入 ${entries.length} 条全局世界书`, `Imported ${entries.length} global lorebook entries`)
        + (skipped ? tr(`，跳过 ${skipped} 条空的`, `, skipped ${skipped} empty ones`) : "");
    }
    default:
      return null;
  }
}

function describeCard({ card, isSealed, lorebookCount, regexCount }: ImportedCardBundle): string {
  return isSealed
    ? tr(`已导入作者保护卡「${card.name}」，仅限本地游玩。`, `Imported the protected card “${card.name}” for local play.`)
    : tr(
        `已导入「${card.name}」，世界书 ${lorebookCount} 条，正则 ${regexCount} 条。`,
        `Imported “${card.name}” with ${lorebookCount} lorebook entries and ${regexCount} scripts.`
      );
}

/** Takes in any file: cards, presets, scripts and lorebooks. Opens a chat for the last card, or what `open` does. */
export async function importFiles(
  files: FileList | readonly File[],
  open: (card: CharacterCard) => unknown = (card) => startSession(card)
): Promise<void> {
  let lastCard: CharacterCard | null = null;
  for (const file of Array.from(files)) {
    try {
      const isCardFile = /\.(png|charx|zip)$/i.test(file.name) || file.type.startsWith("image/");
      if (!isCardFile && file.size <= MAX_JSON_BYTES) {
        const text = await file.text();
        if (/\.json$/i.test(file.name) || /^\s*[{[]/.test(text)) {
          const done = await importJson(text, file.name);
          if (done) {
            notify(done);
            continue;
          }
        }
      }
      const imported = await importCardFile(file);
      lastCard = imported.card;
      notify(describeCard(imported));
    } catch (err) {
      notify(tr(`导入 ${file.name} 失败：${errorText(err)}`, `Could not import ${file.name}: ${errorText(err)}`));
    }
  }
  await reloadAll();
  if (lastCard) await open(lastCard);
}

export interface DiscoverImportWatch {
  /** Called for a series after each of its cards */
  onProgress?: (done: number, total: number) => void;
  /** Gets the reason of a failure, which is otherwise shown as a toast */
  onFailure?: (reason: string) => void;
}

/** Downloads a series card by card. Cards already in the library are used as they are. */
async function importSeries(
  item: DiscoverCardItem,
  members: DiscoverCardItem[],
  play: boolean,
  { onProgress, onFailure = notify }: DiscoverImportWatch
): Promise<void> {
  const { cards } = getState();
  const wanted = (item.series?.name ?? item.name).trim().replace(/\s+/g, " ").slice(0, 60);
  const seriesName =
    cards.find((c) => c.seriesName?.toLowerCase() === wanted.toLowerCase())?.seriesName ?? wanted;
  const done: CharacterCard[] = [];
  let failure = "";
  for (const [position, member] of members.entries()) {
    try {
      let card = cards.find((c) => c.source === member.source && c.remoteId === member.remoteId);
      if (!card) {
        const { bytes, filename, coverBlob } = await downloadDiscoverCardBinary(member);
        ({ card } = await importCardFromBinary(bytes, filename, {
          source: member.source, remoteId: member.remoteId, coverBlob, autoEnableLosslessCn: true,
        }));
      }
      const seriesOrder = member.series?.index ?? position;
      await db.cards.update(card.id, { seriesName, seriesOrder });
      done.push({ ...card, seriesName, seriesOrder });
      onProgress?.(done.length, members.length);
    } catch (err) {
      failure = `「${member.name}」：${errorText(err)}`;
      break;
    }
  }
  await reloadAll();
  if (failure) {
    onFailure(tr(
      `系列「${seriesName}」导入了 ${done.length}/${members.length} 张，第 ${done.length + 1} 张失败：${failure}`,
      `Series “${seriesName}”: ${done.length}/${members.length} cards imported; card ${done.length + 1} failed: ${failure}`
    ));
    return;
  }
  if (play && done[0]) await startSession(done[0]);
  notify(tr(
    `系列「${seriesName}」共 ${done.length} 张已入库${play ? "，从第一张开始" : ""}。`,
    `Series “${seriesName}” (${done.length} cards) is in your library${play ? "; the first one is open" : ""}.`
  ));
}

/** Brings a card of the workshop into the library, and opens a chat when `play`. */
export async function importFromDiscover(
  item: DiscoverCardItem,
  play: boolean,
  watch: DiscoverImportWatch = {}
): Promise<void> {
  if (item.seriesMembers && item.seriesMembers.length > 1) {
    await importSeries(item, item.seriesMembers, play, watch);
    return;
  }
  try {
    const { bytes, filename, coverBlob } = await downloadDiscoverCardBinary(item);
    const imported = await importCardFromBinary(bytes, filename, {
      source: item.source, remoteId: item.remoteId, coverBlob, autoEnableLosslessCn: true,
    });
    await reloadAll();
    if (play) await startSession(imported.card);
    notify(describeCard(imported));
  } catch (err) {
    (watch.onFailure ?? notify)(tr(`下载失败：${errorText(err)}`, `Download failed: ${errorText(err)}`));
  }
}

export async function importFromUrl(url: string): Promise<void> {
  try {
    const { bytes, filename, coverBlob } = await downloadCardFromDirectUrl(url);
    const imported = await importCardFromBinary(bytes, filename, {
      source: "url", coverBlob, autoEnableLosslessCn: true,
    });
    await reloadAll();
    await startSession(imported.card);
    notify(describeCard(imported));
  } catch (err) {
    notify(tr(`从链接导入失败：${errorText(err)}`, `Could not import from the link: ${errorText(err)}`));
  }
}

/** Takes in a card moved over from FurryBar. */
export async function importMigrated(card: CharacterCard, entries: LorebookEntry[], play: boolean): Promise<void> {
  await db.transaction("rw", [db.cards, db.lorebooks], async () => {
    await db.cards.put(card);
    await db.lorebooks.bulkPut(entries);
  });
  await reloadAll();
  if (play) await startSession(card);
  else setState({ section: "studio", studioCardId: card.id, dialog: null });
  notify(tr(
    `「${card.name}」已搬过来，含 ${entries.length} 条世界书。`,
    `Moved “${card.name}” over with ${entries.length} lorebook entries.`
  ));
}

export interface ExportOptions {
  /** Adds the workshop tag to the card first */
  tag?: string;
  protection?: CardExportProtectionOptions;
}

export type ExportFormat = "png" | "json" | "charx";

export async function exportCard(
  cardId: string,
  format: ExportFormat,
  { tag, protection }: ExportOptions = {}
): Promise<void> {
  try {
    const card = await db.cards.get(cardId);
    if (!card) throw new Error(tr("角色卡不存在", "Character card not found"));
    if (isSealedCard(card)) {
      throw new Error(tr("作者保护卡不能导出", "A protected card can't be exported"));
    }
    if (tag) {
      const updated = { ...card, tags: buildWorkshopExportTags(card.tags, tag), updatedAt: Date.now() };
      await db.cards.put(updated);
      setState((now) => ({ cards: now.cards.map((c) => (c.id === cardId ? updated : c)) }));
    }
    const write = { png: exportCardAsPngBlob, json: exportCardAsJsonBlob, charx: exportCardAsCharxBlob }[format];
    const { blob, filename, isSealed } = await write(cardId, { protection });
    const { savedPath } = await saveFileOnDevice(blob, filename);
    notify(isSealed
      ? tr(`已导出保护卡 ${savedPath}，本机原稿仍可编辑。`, `Exported the protected card ${savedPath}. Your original is still editable.`)
      : tr(`已导出 ${savedPath}`, `Exported ${savedPath}`));
  } catch (err) {
    notify(tr(`导出失败：${errorText(err)}`, `Export failed: ${errorText(err)}`));
  }
}
