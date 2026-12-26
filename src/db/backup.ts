import { db } from "./database";
import { upgradeToV4 } from "./upgrade-v4";
import type {
  AppSettings,
  AssetBlobRecord,
  CharacterCard,
  ChatAppearance,
  RegexScript,
} from "../types/models";

interface SerializedAsset extends Omit<AssetBlobRecord, "blob"> {
  base64: string;
}

interface SerializedChatAppearance extends Omit<ChatAppearance, "image"> {
  image?: { base64: string; mimeType: string };
}

export interface FullBackupPayload {
  schema: "atelier-tavern-backup-v1";
  exportedAt: string;
  cards: unknown[];
  assets: SerializedAsset[];
  sessions: unknown[];
  chatAppearances?: SerializedChatAppearance[];
  messages: unknown[];
  lorebooks: unknown[];
  regexScripts: unknown[];
  personas: unknown[];
  promptPresets: unknown[];
  apiPresets: unknown[];
  settings: unknown[];
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("Blob encode failed"));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || "application/octet-stream" });
}

export async function exportFullBackup(): Promise<FullBackupPayload> {
  const [
    cards,
    rawAssets,
    sessions,
    rawChatAppearances,
    messages,
    lorebooks,
    regexScripts,
    personas,
    promptPresets,
    apiPresets,
    settings,
  ] = await Promise.all([
    db.cards.toArray(),
    db.assets.toArray(),
    db.sessions.toArray(),
    db.chatAppearances.toArray(),
    db.messages.toArray(),
    db.lorebooks.toArray(),
    db.regexScripts.toArray(),
    db.personas.toArray(),
    db.promptPresets.toArray(),
    db.apiPresets.toArray(),
    db.settings.toArray(),
  ]);

  const assets: SerializedAsset[] = [];
  for (const a of rawAssets) {
    const base64 = await blobToBase64(a.blob);
    assets.push({
      id: a.id,
      cardId: a.cardId,
      name: a.name,
      uri: a.uri,
      kind: a.kind,
      mimeType: a.mimeType,
      createdAt: a.createdAt,
      base64,
    });
  }

  const chatAppearances = await Promise.all(rawChatAppearances.map(async ({ image, ...appearance }) => ({
    ...appearance,
    image: image && { base64: await blobToBase64(image), mimeType: image.type },
  })));

  return {
    schema: "atelier-tavern-backup-v1",
    exportedAt: new Date().toISOString(),
    cards,
    assets,
    sessions,
    chatAppearances,
    messages,
    lorebooks,
    regexScripts,
    personas,
    promptPresets,
    apiPresets,
    settings,
  };
}

export async function importFullBackup(payload: FullBackupPayload): Promise<{
  cards: number;
  sessions: number;
  messages: number;
}> {
  if (!payload || payload.schema !== "atelier-tavern-backup-v1") {
    throw new Error("备份文件格式无效：需要 atelier-tavern-backup-v1 JSON 文件。");
  }

  const assets: AssetBlobRecord[] = (payload.assets || []).map((a) => ({
    id: a.id,
    cardId: a.cardId,
    name: a.name,
    uri: a.uri,
    kind: a.kind,
    mimeType: a.mimeType,
    createdAt: a.createdAt,
    blob: base64ToBlob(a.base64, a.mimeType),
  }));

  const chatAppearances: ChatAppearance[] = (payload.chatAppearances ?? []).map(({ image, ...appearance }) => ({
    ...appearance,
    image: image && base64ToBlob(image.base64, image.mimeType),
  }));

  const upgraded = upgradeToV4({
    settings: (payload.settings ?? []) as AppSettings[],
    regexScripts: (payload.regexScripts ?? []) as RegexScript[],
    cards: (payload.cards ?? []) as CharacterCard[],
  });

  await db.transaction(
    "rw",
    [
      db.cards,
      db.assets,
      db.sessions,
      db.chatAppearances,
      db.messages,
      db.lorebooks,
      db.regexScripts,
      db.personas,
      db.promptPresets,
      db.apiPresets,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.cards.clear(),
        db.assets.clear(),
        db.sessions.clear(),
        db.chatAppearances.clear(),
        db.messages.clear(),
        db.lorebooks.clear(),
        db.regexScripts.clear(),
        db.personas.clear(),
        db.promptPresets.clear(),
        db.apiPresets.clear(),
        db.settings.clear(),
      ]);

      if (payload.cards?.length) await db.cards.bulkPut(payload.cards as never[]);
      if (assets.length) await db.assets.bulkPut(assets);
      if (payload.sessions?.length) await db.sessions.bulkPut(payload.sessions as never[]);
      if (chatAppearances.length) await db.chatAppearances.bulkPut(chatAppearances);
      if (payload.messages?.length) await db.messages.bulkPut(payload.messages as never[]);
      if (payload.lorebooks?.length) await db.lorebooks.bulkPut(payload.lorebooks as never[]);
      if (upgraded.regexScripts.length) await db.regexScripts.bulkPut(upgraded.regexScripts);
      if (payload.personas?.length) await db.personas.bulkPut(payload.personas as never[]);
      if (payload.promptPresets?.length) await db.promptPresets.bulkPut(payload.promptPresets as never[]);
      if (payload.apiPresets?.length) await db.apiPresets.bulkPut(payload.apiPresets as never[]);
      if (upgraded.settings.length) await db.settings.bulkPut(upgraded.settings);
    }
  );

  return {
    cards: payload.cards?.length || 0,
    sessions: payload.sessions?.length || 0,
    messages: payload.messages?.length || 0,
  };
}
