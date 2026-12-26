import Dexie, { type Table } from "dexie";
import type {
  ApiPreset,
  AppSettings,
  AssetBlobRecord,
  CharacterCard,
  ChatAppearance,
  ChatMessage,
  ChatSession,
  LorebookEntry,
  Persona,
  PromptPreset,
  RegexScript,
} from "../types/models";
import { upgradeToV4 } from "./upgrade-v4";

export class AtelierTavernDB extends Dexie {
  cards!: Table<CharacterCard, string>;
  assets!: Table<AssetBlobRecord, string>;
  chatAppearances!: Table<ChatAppearance, string>;
  sessions!: Table<ChatSession, string>;
  messages!: Table<ChatMessage, string>;
  lorebooks!: Table<LorebookEntry, string>;
  regexScripts!: Table<RegexScript, string>;
  personas!: Table<Persona, string>;
  promptPresets!: Table<PromptPreset, string>;
  apiPresets!: Table<ApiPreset, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super("AtelierTavernDB");
    this.version(1).stores({
      cards: "id, name, updatedAt, source, remoteId",
      assets: "id, cardId, uri, kind",
      sessions: "id, cardId, updatedAt",
      messages: "id, sessionId, seq, [sessionId+seq]",
      lorebooks: "id, cardId, enabled, order",
      regexScripts: "id, cardId, enabled, order",
      personas: "id, name, updatedAt",
      promptPresets: "id, name, updatedAt",
      apiPresets: "id, name, protocol, updatedAt",
      settings: "id",
    });
    this.version(2).stores({ chatAppearances: "sessionId" });
    this.version(3)
      .stores({ regexScripts: "id, cardId, presetId, order" })
      .upgrade(async (tx) => {
        const upgraded = upgradeToV4({
          settings: await tx.table("settings").toArray(),
          regexScripts: await tx.table("regexScripts").toArray(),
          cards: await tx.table("cards").toArray(),
        });
        await tx.table("regexScripts").bulkPut(upgraded.regexScripts);
        await tx.table("settings").bulkPut(upgraded.settings);
      });
  }
}

export const db = new AtelierTavernDB();

export function makeId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
