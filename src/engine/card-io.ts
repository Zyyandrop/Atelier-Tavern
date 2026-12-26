import { embedWorkshopAvatar, readWorkshopAvatar } from "./workshop-avatar";
import { buildWorkshopExportTags } from "./workshop-tags";
import { db, makeId } from "../db/database";
import { isDisplayOnly, regexFromString, toStRegexScript } from "./st-regex";
import type {
  AssetBlobRecord,
  CardAssetRef,
  CardExportProtectionOptions,
  CardProtectionMeta,
  CharacterCard,
  ContentRating,
  LorebookEntry,
  RegexScript,
} from "../types/models";
import {
  embedCharaIntoPng,
  extractCharaFromPng,
  isPngBytes,
  renderBlobToPngBytes,
  stripCharaFromPng,
} from "./png-codec";
import {
  buildCharxBytes,
  extractLorebookEntriesFromCardData,
  extractRisuCustomScripts,
  normalizeEmbeddedUri,
  parseCharxBytes,
} from "./charx-codec";
import {
  ATELIER_SEALED_EXTENSION_KEY,
  SEALED_FIRST_MES_PLACEHOLDER,
  buildSealedPublicDescription,
  isSealedCard,
  sealCardPayload,
  unsealCardPayload,
} from "./card-crypto";

export function isLikelyEnglishCard(fields: {
  description?: string;
  firstMes?: string;
  scenario?: string;
}): boolean {
  const sample = `${fields.description || ""}\n${fields.firstMes || ""}\n${fields.scenario || ""}`.trim();
  if (!sample) return false;
  const cjk = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (sample.match(/[A-Za-z]/g) || []).length;
  return latin >= 60 && cjk / Math.max(1, cjk + latin) < 0.12;
}

export interface ImportedCardBundle {
  card: CharacterCard;
  lorebookCount: number;
  regexCount: number;
  assetCount: number;
  isSealed?: boolean;
}

function normalizeCardJsonToModel(
  rawJson: Record<string, unknown>,
  options: {
    cardId: string;
    source?: string;
    remoteId?: string;
    autoEnableLosslessCn?: boolean;
  }
): {
  card: CharacterCard;
  lorebooks: LorebookEntry[];
  regexScripts: RegexScript[];
} {
  const isWrapped =
    rawJson.data && typeof rawJson.data === "object" && !Array.isArray(rawJson.data);
  const d = (isWrapped ? rawJson.data : rawJson) as Record<string, unknown>;
  const now = Date.now();

  const name = String(d.name || rawJson.name || "未命名角色").trim();
  const description = String(d.description || "");
  const personality = String(d.personality || "");
  const scenario = String(d.scenario || "");
  const firstMes = String(d.first_mes || d.firstMes || "");
  const alternateGreetings = Array.isArray(d.alternate_greetings)
    ? d.alternate_greetings.map((s) => String(s)).filter((s) => s.trim().length > 0)
    : Array.isArray(d.alternateGreetings)
    ? d.alternateGreetings.map((s) => String(s)).filter((s) => s.trim().length > 0)
    : [];
  const tags = Array.isArray(d.tags)
    ? d.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  const ext = (d.extensions || {}) as Record<string, unknown>;
  const atelierExt = (ext.atelier_tavern || {}) as Record<string, unknown>;
  const sealedExtRaw = ext[ATELIER_SEALED_EXTENSION_KEY] as Record<string, unknown> | undefined;

  const isSealedExt = Boolean(
    sealedExtRaw &&
      sealedExtRaw.level === "sealed" &&
      typeof sealedExtRaw.sealedPayload === "string" &&
      sealedExtRaw.sealedPayload.length > 0
  );

  const lorebooks = isSealedExt
    ? []
    : extractLorebookEntriesFromCardData(d, options.cardId);
  const risuRegex = isSealedExt
    ? []
    : extractRisuCustomScripts(d).map((r) => ({
        ...r,
        cardId: options.cardId,
      }));

  const isEn = isLikelyEnglishCard({ description, firstMes, scenario });

  const lowerTags = tags.map((t) => t.toLowerCase());
  const guessedKind =
    atelierExt.cardKind === "world" ||
    lowerTags.some((t) => t === "world" || t === "大世界" || t === "scenario" || t === "rpg-world")
      ? "world"
      : "character";

  const protection: CardProtectionMeta | undefined = isSealedExt && sealedExtRaw
    ? {
        level: "sealed",
        version: 1,
        sealedPayload: String(sealedExtRaw.sealedPayload),
        keepFirstMesPublic: sealedExtRaw.keepFirstMesPublic !== false,
        antiLeakGuard: sealedExtRaw.antiLeakGuard !== false,
        allowPlayerStyleTweak: sealedExtRaw.allowPlayerStyleTweak !== false,
        sealedLorebookCount: Number(sealedExtRaw.sealedLorebookCount || 0),
        sealedRegexCount: Number(sealedExtRaw.sealedRegexCount || 0),
        sealedStorylineCount: Number(sealedExtRaw.sealedStorylineCount || 0),
        estimatedSealedTokens: Number(sealedExtRaw.estimatedSealedTokens || 0),
        sealedAt: Number(sealedExtRaw.sealedAt || now),
      }
    : undefined;

  const card: CharacterCard = {
    id: options.cardId,
    name,
    cardKind: guessedKind,
    species: typeof atelierExt.species === "string" ? atelierExt.species : undefined,
    gender:
      atelierExt.gender === "male" || atelierExt.gender === "female"
        ? atelierExt.gender
        : "any",
    tagline: String(d.tagline || (!isSealedExt ? d.creator_notes : "") || "").slice(0, 160),
    description: isSealedExt ? "" : description,
    personality: isSealedExt ? "" : personality,
    scenario: isSealedExt ? "" : scenario,
    firstMes: isSealedExt
      ? protection?.keepFirstMesPublic && firstMes !== SEALED_FIRST_MES_PLACEHOLDER
        ? firstMes
        : ""
      : firstMes,
    alternateGreetings: isSealedExt ? [] : alternateGreetings,
    mesExample: isSealedExt ? "" : String(d.mes_example || ""),
    systemPrompt: isSealedExt ? "" : String(d.system_prompt || ""),
    postHistoryInstructions: isSealedExt ? "" : String(d.post_history_instructions || ""),
    responseFormat: isSealedExt ? "" : String(atelierExt.responseFormat || ""),
    freeModeRules: isSealedExt ? "" : String(atelierExt.freeModeRules || ""),
    storylines: isSealedExt
      ? []
      : Array.isArray(atelierExt.storylines)
      ? (atelierExt.storylines as CharacterCard["storylines"])
      : [],
    creatorNotes: isSealedExt ? "" : String(d.creator_notes || ""),
    tags,
    creator: String(d.creator || ""),
    characterVersion: String(d.character_version || "1.0"),
    spec:
      String(rawJson.spec || "").toLowerCase() === "chara_card_v3"
        ? "chara_card_v3"
        : "chara_card_v2",
    assets: [],
    englishLosslessCn: options.autoEnableLosslessCn ? isEn : false,
    protection,
    source: options.source,
    remoteId: options.remoteId,
    createdAt: now,
    updatedAt: now,
  };

  return { card, lorebooks, regexScripts: risuRegex };
}

export async function importCardFromBinary(
  bytes: Uint8Array,
  filename: string,
  meta?: {
    source?: string;
    remoteId?: string;
    coverBlob?: Blob | null;
    autoEnableLosslessCn?: boolean;
  }
): Promise<ImportedCardBundle> {
  const lower = filename.toLowerCase();
  const cardId = makeId("card");
  const now = Date.now();

  let rawJson: Record<string, unknown>;
  const assetsToSave: AssetBlobRecord[] = [];
  const assetRefs: CardAssetRef[] = [];
  let extraRegex: RegexScript[] = [];

  // Detect format by magic bytes first, then filename extension
  const isZipMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05);

  if (lower.endsWith(".charx") || isZipMagic) {
    const parsed = parseCharxBytes(bytes);
    rawJson = parsed.rawCardJson;
    for (const item of parsed.extractedAssets) {
      const assetId = makeId("asset");
      assetRefs.push({
        assetId,
        ...item.ref,
      });
      assetsToSave.push({
        id: assetId,
        cardId,
        name: item.ref.name,
        uri: item.ref.uri,
        kind: item.ref.type,
        mimeType: item.ref.mimeType,
        blob: item.blob,
        createdAt: now,
      });
    }
    extraRegex = parsed.risuRegexScripts.map((r) => ({ ...r, cardId }));
  } else if (isPngBytes(bytes) || lower.endsWith(".png")) {
    const extracted = extractCharaFromPng(bytes);
    rawJson = extracted.json;
    const assetId = makeId("asset");
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const pngBlob = new Blob([copy], { type: "image/png" });
    assetRefs.push({
      assetId,
      type: "icon",
      name: "main",
      uri: "embedded://assets/icon/main.png",
      ext: "png",
      mimeType: "image/png",
    });
    assetsToSave.push({
      id: assetId,
      cardId,
      name: "main",
      uri: "embedded://assets/icon/main.png",
      kind: "icon",
      mimeType: "image/png",
      blob: pngBlob,
      createdAt: now,
    });
  } else {
    const text = new TextDecoder("utf-8").decode(bytes);
    rawJson = JSON.parse(text) as Record<string, unknown>;
  }

  const coverBlob = meta?.coverBlob ?? readWorkshopAvatar(rawJson);
  if (coverBlob && !assetRefs.some((a) => a.type === "icon")) {
    const assetId = makeId("asset");
    const mime = coverBlob.type || "image/png";
    const ext = mime.split("/")[1]?.replace("jpeg", "jpg") || "png";
    assetRefs.push({
      assetId,
      type: "icon",
      name: "main",
      uri: `embedded://assets/icon/main.${ext}`,
      ext,
      mimeType: mime,
    });
    assetsToSave.push({
      id: assetId,
      cardId,
      name: "main",
      uri: `embedded://assets/icon/main.${ext}`,
      kind: "icon",
      mimeType: mime,
      blob: coverBlob,
      createdAt: now,
    });
  }

  const normalized = normalizeCardJsonToModel(rawJson, {
    cardId,
    source: meta?.source || "local",
    remoteId: meta?.remoteId,
    autoEnableLosslessCn: meta?.autoEnableLosslessCn ?? false,
  });

  const isSealed = isSealedCard(normalized.card);
  let verifiedSealedLoreCount = normalized.card.protection?.sealedLorebookCount || 0;
  let verifiedSealedRegexCount = normalized.card.protection?.sealedRegexCount || 0;
  let sealedAutoCn = normalized.card.englishLosslessCn;

  // Verify sealed payload integrity in memory during import (never storing plaintext to IndexedDB!)
  if (isSealed && normalized.card.protection) {
    const unsealed = await unsealCardPayload(normalized.card.protection.sealedPayload, cardId);
    verifiedSealedLoreCount = unsealed.lorebooks.length;
    verifiedSealedRegexCount = unsealed.regexScripts.length;
    if (meta?.autoEnableLosslessCn && normalized.card.protection.allowPlayerStyleTweak) {
      sealedAutoCn = isLikelyEnglishCard({
        description: unsealed.fields.description,
        firstMes: unsealed.fields.firstMes,
        scenario: unsealed.fields.scenario,
      });
    }
    normalized.card.protection = {
      ...normalized.card.protection,
      sealedLorebookCount: verifiedSealedLoreCount,
      sealedRegexCount: verifiedSealedRegexCount,
      sealedStorylineCount: unsealed.fields.storylines.length,
    };
  }

  // Deduplicate regex scripts if parseCharxBytes + normalize both extracted them (never store plaintext regex for sealed cards)
  const combinedRegex = isSealed
    ? []
    : extraRegex.length
    ? extraRegex
    : normalized.regexScripts;

  const iconRef = assetRefs.find((a) => a.type === "icon") || assetRefs[0];
  const bgRef = assetRefs.find((a) => a.type === "background");

  const finalCard: CharacterCard = {
    ...normalized.card,
    englishLosslessCn: sealedAutoCn,
    assets: assetRefs,
    avatarAssetId: iconRef?.assetId,
    backgroundAssetId: bgRef?.assetId,
  };

  await db.transaction(
    "rw",
    [db.cards, db.assets, db.lorebooks, db.regexScripts],
    async () => {
      await db.cards.put(finalCard);
      if (assetsToSave.length) await db.assets.bulkPut(assetsToSave);
      if (!isSealed && normalized.lorebooks.length) {
        await db.lorebooks.bulkPut(normalized.lorebooks);
      }
      if (!isSealed && combinedRegex.length) {
        await db.regexScripts.bulkPut(combinedRegex);
      }
    }
  );

  return {
    card: finalCard,
    lorebookCount: isSealed ? verifiedSealedLoreCount : normalized.lorebooks.length,
    regexCount: isSealed ? verifiedSealedRegexCount : combinedRegex.length,
    assetCount: assetsToSave.length,
    isSealed,
  };
}

export async function importCardFile(file: File): Promise<ImportedCardBundle> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return importCardFromBinary(bytes, file.name, { source: "upload" });
}

export function buildV3CardJson(
  card: CharacterCard,
  lorebooks: LorebookEntry[],
  regexScripts: RegexScript[]
): Record<string, unknown> {
  return {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: card.name,
      tagline: card.tagline || undefined,
      description: card.description,
      personality: card.personality,
      scenario: card.scenario,
      first_mes: card.firstMes,
      alternate_greetings: card.alternateGreetings,
      mes_example: card.mesExample,
      system_prompt: card.systemPrompt,
      post_history_instructions: card.postHistoryInstructions,
      creator_notes: card.creatorNotes,
      tags: card.tags,
      creator: card.creator || "Atelier Tavern",
      character_version: card.characterVersion || "1.0",
      assets: card.assets.map((a) => ({
        type: a.type,
        uri: a.uri,
        name: a.name,
        ext: a.ext,
      })),
      character_book: lorebooks.length
        ? {
            name: `${card.name} World Info`,
            entries: lorebooks.map((lb, idx) => ({
              id: idx + 1,
              keys: lb.keys,
              content: lb.content,
              enabled: lb.enabled,
              insertion_order: lb.order,
              case_sensitive: lb.caseSensitive,
              use_regex: lb.useRegex,
              constant: lb.mode === "constant",
              name: lb.title,
              position: lb.position,
              extensions: {
                position: lb.position,
                depth: lb.depth,
                role: lb.role,
                scan_depth: lb.scanDepth,
                sticky: lb.sticky,
                cooldown: lb.cooldown,
              },
            })),
          }
        : undefined,
      extensions: {
        atelier_tavern: {
          cardKind: card.cardKind,
          species: card.species,
          gender: card.gender,
          responseFormat: card.responseFormat,
          freeModeRules: card.freeModeRules,
          storylines: card.storylines,
          regexFormat: "st",
        },
        regex_scripts: regexScripts.map(toStRegexScript),
        risuai: {
          customScripts: regexScripts.map((r) => {
            const regex = regexFromString(r.findRegex);
            return {
              comment: r.scriptName,
              in: regex?.source ?? r.findRegex,
              out: r.replaceString.replace(/{{match}}/gi, "$$&"),
              type: isDisplayOnly(r)
                ? "editdisplay"
                : r.promptOnly && !r.markdownOnly
                ? "editprocess"
                : "editoutput",
              flag: regex?.flags ?? "",
              ableFlag: true,
              enabled: !r.disabled,
            };
          }),
        },
      },
    },
  };
}

export async function buildSealedV3CardJson(
  card: CharacterCard,
  lorebooks: LorebookEntry[],
  regexScripts: RegexScript[],
  protectionOptions?: CardExportProtectionOptions
): Promise<Record<string, unknown>> {
  const sealedMeta = await sealCardPayload(card, lorebooks, regexScripts, {
    level: "sealed",
    keepFirstMesPublic: protectionOptions?.keepFirstMesPublic !== false,
    antiLeakGuard: protectionOptions?.antiLeakGuard !== false,
    allowPlayerStyleTweak: protectionOptions?.allowPlayerStyleTweak !== false,
  });

  return {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: card.name,
      tagline: card.tagline,
      description: buildSealedPublicDescription(card),
      personality: "",
      scenario: "",
      first_mes: sealedMeta.keepFirstMesPublic
        ? card.firstMes
        : SEALED_FIRST_MES_PLACEHOLDER,
      alternate_greetings: [],
      mes_example: "",
      system_prompt: "",
      post_history_instructions: "",
      creator_notes: card.tagline || "AtelierTavern Lv.1 作者保护卡（核心设定与世界书已加密）",
      tags: card.tags,
      creator: card.creator || "Atelier Tavern",
      character_version: card.characterVersion || "1.0",
      assets: card.assets.map((a) => ({
        type: a.type,
        uri: a.uri,
        name: a.name,
        ext: a.ext,
      })),
      extensions: {
        atelier_tavern: {
          cardKind: card.cardKind,
          species: card.species,
          gender: card.gender,
        },
        [ATELIER_SEALED_EXTENSION_KEY]: sealedMeta,
        risuai: {
          customScripts: [],
        },
      },
    },
  };
}

export async function exportCardAsJsonBlob(
  cardId: string,
  options?: { protection?: CardExportProtectionOptions; workshopTag?: string; includeWorkshopAvatar?: boolean; workshopRating?: ContentRating }
): Promise<{
  filename: string;
  blob: Blob;
  isSealed: boolean;
}> {
  const card = await db.cards.get(cardId);
  if (!card) throw new Error("角色卡不存在");
  if (isSealedCard(card)) {
    throw new Error("该角色卡已开启作者保护锁（Lv.1），禁止导出明文或二次打包。");
  }
  const [lorebooks, regexScripts, avatar] = await Promise.all([
    db.lorebooks.where("cardId").equals(cardId).toArray(),
    db.regexScripts.where("cardId").equals(cardId).toArray(),
    options?.includeWorkshopAvatar && card.avatarAssetId ? db.assets.get(card.avatarAssetId) : undefined,
  ]);
  const exportCard = options?.workshopTag === undefined
    ? card
    : { ...card, tags: buildWorkshopExportTags(card.tags, options.workshopTag) };
  const isSealedExport = options?.protection?.level === "sealed";
  const v3 = isSealedExport
    ? await buildSealedV3CardJson(exportCard, lorebooks, regexScripts, options?.protection)
    : buildV3CardJson(exportCard, lorebooks, regexScripts);
  if (options?.includeWorkshopAvatar && !avatar?.blob) throw new Error("请先设置角色头像，再带头像投稿。");
  const workshopCard = options?.workshopRating ? { ...v3, atelier_workshop_rating: options.workshopRating } : v3;
  const content = avatar?.blob ? await embedWorkshopAvatar(workshopCard, avatar.blob) : JSON.stringify(workshopCard, null, 2);
  const safeName = card.name.replace(/[\\/:*?"<>|]/g, "_") || "character";
  return {
    filename: isSealedExport ? `${safeName}_保护卡.v3.json` : `${safeName}.v3.json`,
    blob: new Blob([content], { type: "application/json" }),
    isSealed: isSealedExport,
  };
}

export async function exportCardAsPngBlob(
  cardId: string,
  options?: { protection?: CardExportProtectionOptions }
): Promise<{
  filename: string;
  blob: Blob;
  isSealed: boolean;
}> {
  const card = await db.cards.get(cardId);
  if (!card) throw new Error("角色卡不存在");
  if (isSealedCard(card)) {
    throw new Error("该角色卡已开启作者保护锁（Lv.1），禁止导出明文或二次打包。");
  }
  const [lorebooks, regexScripts, avatarAsset] = await Promise.all([
    db.lorebooks.where("cardId").equals(cardId).toArray(),
    db.regexScripts.where("cardId").equals(cardId).toArray(),
    card.avatarAssetId ? db.assets.get(card.avatarAssetId) : Promise.resolve(undefined),
  ]);
  const isSealedExport = options?.protection?.level === "sealed";
  const v3 = isSealedExport
    ? await buildSealedV3CardJson(card, lorebooks, regexScripts, options?.protection)
    : buildV3CardJson(card, lorebooks, regexScripts);
  const v2 = {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: v3.data,
  };
  const basePng = await renderBlobToPngBytes(avatarAsset?.blob);
  const embedded = embedCharaIntoPng(basePng, v3, v2);
  const copy = new Uint8Array(embedded.byteLength);
  copy.set(embedded);
  const safeName = card.name.replace(/[\\/:*?"<>|]/g, "_") || "character";
  return {
    filename: isSealedExport ? `${safeName}_保护卡.png` : `${safeName}.png`,
    blob: new Blob([copy], { type: "image/png" }),
    isSealed: isSealedExport,
  };
}

/** The card with every picture that belongs to it, as one archive. */
export async function exportCardAsCharxBlob(
  cardId: string,
  options?: { protection?: CardExportProtectionOptions }
): Promise<{
  filename: string;
  blob: Blob;
  isSealed: boolean;
}> {
  const card = await db.cards.get(cardId);
  if (!card) throw new Error("角色卡不存在");
  if (isSealedCard(card)) {
    throw new Error("该角色卡已开启作者保护锁（Lv.1），禁止导出明文或二次打包。");
  }
  const [lorebooks, regexScripts, records] = await Promise.all([
    db.lorebooks.where("cardId").equals(cardId).toArray(),
    db.regexScripts.where("cardId").equals(cardId).toArray(),
    db.assets.where("cardId").equals(cardId).toArray(),
  ]);
  const refs = new Map(card.assets.map((ref) => [ref.assetId, ref]));
  const files: Array<{ path: string; bytes: Uint8Array }> = [];
  const taken = new Set<string>();
  const assets: CardAssetRef[] = card.assets.filter((ref) => !records.some((r) => r.id === ref.assetId));
  // A picture that was replaced is still stored: only what the card uses goes along.
  const used = records.filter((r) => refs.has(r.id) || r.id === card.avatarAssetId || r.id === card.backgroundAssetId);
  used.sort((a, b) => Number(b.id === card.avatarAssetId) - Number(a.id === card.avatarAssetId));
  for (const record of used) {
    const ref = refs.get(record.id);
    const type = record.id === card.avatarAssetId ? "icon"
      : record.id === card.backgroundAssetId ? "background"
      : ref?.type ?? record.kind;
    const ext = ref?.ext || record.mimeType.split("/")[1]?.replace("jpeg", "jpg") || "png";
    let path = (ref && normalizeEmbeddedUri(ref.uri)) || `assets/${type}/${type === "icon" ? "main" : record.id}.${ext}`;
    if (taken.has(path.toLowerCase())) path = `assets/${type}/${record.id}.${ext}`;
    taken.add(path.toLowerCase());
    const bytes = new Uint8Array(await record.blob.arrayBuffer());
    files.push({ path, bytes: isPngBytes(bytes) ? stripCharaFromPng(bytes) : bytes });
    assets.push({
      assetId: record.id,
      type,
      name: ref?.name || (type === "icon" ? "main" : record.name),
      uri: `embeded://${path}`,
      ext,
      mimeType: record.mimeType,
    });
  }
  const isSealedExport = options?.protection?.level === "sealed";
  const v3 = isSealedExport
    ? await buildSealedV3CardJson({ ...card, assets }, lorebooks, regexScripts, options?.protection)
    : buildV3CardJson({ ...card, assets }, lorebooks, regexScripts);
  const packed = buildCharxBytes(v3, files);
  const copy = new Uint8Array(packed.byteLength);
  copy.set(packed);
  const safeName = card.name.replace(/[\\/:*?"<>|]/g, "_") || "character";
  return {
    filename: isSealedExport ? `${safeName}_保护卡.charx` : `${safeName}.charx`,
    blob: new Blob([copy], { type: "application/zip" }),
    isSealed: isSealedExport,
  };
}
