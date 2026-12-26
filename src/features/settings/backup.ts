import { db } from "../../db/database";
import { exportFullBackup, importFullBackup, type FullBackupPayload } from "../../db/backup";
import { ensureSeedData } from "../../db/seed";
import { saveFileOnDevice } from "../../engine/platform-http";
import { reloadAll, updateSettings } from "../../state/data";
import { stopGeneration } from "../../state/generation";
import { getState } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { tr } from "../../ui";

const LAST_KEY = "atelier-last-backup";

/** When a backup was last saved on this device. */
export function lastBackup(): Date | null {
  const time = Number(localStorage.getItem(LAST_KEY));
  return time ? new Date(time) : null;
}

export interface Contents {
  cards: number;
  sessions: number;
  messages: number;
  lorebooks: number;
  scripts: number;
  personas: number;
}

export async function countDevice(): Promise<Contents> {
  const [cards, sessions, messages, lorebooks, scripts, personas] = await Promise.all(
    [db.cards, db.sessions, db.messages, db.lorebooks, db.regexScripts, db.personas].map((table) => table.count())
  );
  return { cards, sessions, messages, lorebooks, scripts, personas };
}

const countBackup = (b: FullBackupPayload): Contents => ({
  cards: b.cards?.length ?? 0,
  sessions: b.sessions?.length ?? 0,
  messages: b.messages?.length ?? 0,
  lorebooks: b.lorebooks?.length ?? 0,
  scripts: b.regexScripts?.length ?? 0,
  personas: b.personas?.length ?? 0,
});

/** Everything as one file. Says where it went. */
export async function saveBackup(withKeys: boolean): Promise<string> {
  const backup = await exportFullBackup();
  if (!withKeys) backup.apiPresets = (backup.apiPresets as ApiPreset[]).map((p) => ({ ...p, apiKey: "" }));
  const day = new Date();
  const stamp = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const { savedPath } = await saveFileOnDevice(blob, `atelier-tavern-${stamp}.json`);
  localStorage.setItem(LAST_KEY, String(Date.now()));
  return savedPath;
}

export interface OpenedBackup {
  payload: FullBackupPayload;
  contents: Contents;
  savedAt: Date | null;
}

/** Reads a file without changing anything. */
export async function openBackup(file: File): Promise<OpenedBackup> {
  let payload: FullBackupPayload;
  try {
    payload = JSON.parse(await file.text()) as FullBackupPayload;
  } catch {
    throw new Error(tr("这个文件读不出来，可能不完整。", "This file can't be read. It may be incomplete."));
  }
  if (payload?.schema !== "atelier-tavern-backup-v1") {
    throw new Error(
      tr("这不是 Atelier Tavern 的备份。角色卡和预设请从「对话」页导入。", "This is no backup of Atelier Tavern. Import cards and presets from the chats page.")
    );
  }
  const savedAt = new Date(payload.exportedAt);
  return { payload, contents: countBackup(payload), savedAt: Number.isNaN(savedAt.getTime()) ? null : savedAt };
}

/** Puts a backup in the place of everything on the device. */
export async function restoreBackup({ payload }: OpenedBackup): Promise<void> {
  stopGeneration();
  // A backup without keys leaves the keys of this device in place.
  const keys = new Map(getState().apiPresets.map((p) => [p.id, p]));
  const apiPresets = (payload.apiPresets as ApiPreset[] | undefined)?.map((p) => {
    const here = keys.get(p.id);
    return !p.apiKey && here?.apiKey && here.baseUrl === p.baseUrl ? { ...p, apiKey: here.apiKey } : p;
  });
  await importFullBackup({ ...payload, apiPresets: apiPresets ?? [] });
  // What a file of an older version lacks, and the repairs that a first start would make.
  await ensureSeedData();
  await reloadAll();
  await updateSettings({ welcomeDone: true });
}
