import { db } from "./database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
} from "../engine/billing";
import { DEFAULT_SMALL_MODEL_CONFIG } from "../engine/small-model-helper";
import type {
  ApiPreset,
  AppSettings,
  Persona,
  PromptPreset,
} from "../types/models";

export const DEFAULT_PERSONA_ID = "persona_default_traveler";
export const DEFAULT_PROMPT_PRESET_ID = "prompt_preset_atelier_default";
export const DEFAULT_API_OPENROUTER_ID = "api_openrouter_opus_pure";

// Legacy built-in demo IDs removed automatically on clean-slate upgrade
const LEGACY_DEMO_CARD_IDS = [
  "card_clockwork_archivist",
  "card_kane_wolf_steward",
  "card_mistport_grand_world",
];
const LEGACY_DEMO_SESSION_IDS = [
  "session_clockwork_intro",
  "session_mistport_group_demo",
];
const LEGACY_DEMO_ASSET_IDS = [
  "asset_demo_clockwork_avatar",
  "asset_demo_wolf_avatar",
  "asset_demo_world_avatar",
];
const LEGACY_DEMO_LOREBOOK_IDS = [
  "lb_demo_mistport_constant",
  "lb_demo_seventh_minute",
  "lb_demo_council_depth",
  "lb_world_tide_clock",
];
const LEGACY_DEMO_REGEX_IDS = ["rx_demo_quote_polish"];
const LEGACY_EXTRA_API_IDS = [
  "api_anthropic_native",
  "api_deepseek_v3",
  "api_openrouter_sonnet_pure",
];

function createCleanPersona(now: number): Persona {
  return {
    id: DEFAULT_PERSONA_ID,
    name: "旅人",
    species: "",
    description: "",
    isDefault: true,
    updatedAt: now,
  };
}

function createCleanPromptPreset(now: number): PromptPreset {
  return {
    id: DEFAULT_PROMPT_PRESET_ID,
    name: "纯空白结构（无预设文本）",
    enforcePersonaAndStateBoundary: false,
    updatedAt: now,
    blocks: [
      {
        id: "blk_system",
        kind: "system",
        label: "系统指令（System，默认留空）",
        enabled: false,
        content: "",
      },
      {
        id: "blk_style",
        kind: "style_preset",
        label: "自定义文风（默认留空）",
        enabled: false,
        content: "",
      },
      {
        id: "blk_lore_before",
        kind: "lorebook_before",
        label: "世界书（角色设定前）",
        enabled: true,
      },
      {
        id: "blk_character",
        kind: "character",
        label: "角色设定与场景（Character / World）",
        enabled: true,
      },
      {
        id: "blk_lore_after",
        kind: "lorebook_after",
        label: "世界书（角色设定后）",
        enabled: true,
      },
      {
        id: "blk_persona",
        kind: "persona",
        label: "玩家身份卡（Persona）",
        enabled: true,
      },
      {
        id: "blk_history",
        kind: "history",
        label: "对话历史（含 @D 深度世界书）",
        enabled: true,
      },
      {
        id: "blk_an",
        kind: "authors_note",
        label: "作者笔记（Author's Note，默认留空）",
        enabled: false,
        depth: 1,
        role: "system",
        content: "",
      },
    ],
  };
}

function createCleanOpenRouterPreset(now: number): ApiPreset {
  return {
    id: DEFAULT_API_OPENROUTER_ID,
    name: "OpenRouter",
    shortLabel: "OpenRouter",
    note: "个人 OpenRouter 接入，自动兼容 Claude 5 / Opus 4.6 / DeepSeek V4 / Gemini 4 与 Prompt Caching。",
    protocol: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    model: "anthropic/claude-opus-4.6",
    temperature: 0.85,
    topP: 0.95,
    maxTokens: 8192,
    openRouterPureLock: false,
    openRouterProviders: ["Google", "Amazon Bedrock", "Anthropic"],
    enablePromptCaching: true,
    cacheTtl: "5m",
    thinkingEffort: "off",
    allowEnglishThinking: false,
    isActive: true,
    updatedAt: now,
  };
}

/**
 * Clean-slate initializer:
 * - Zero built-in demo character cards, zero demo sessions, zero pre-written prompt presets.
 * - Only a single clean OpenRouter API slot (no Anthropic direct / DeepSeek extra channels).
 * - Safely migrates existing installs by removing untouched built-in demos & unused extra channels
 *   while preserving any user-created cards, chats, or presets that already contain an API key.
 */
export async function ensureSeedData(): Promise<void> {
  const existingSettings = await db.settings.get("singleton");
  const now = Date.now();

  if (existingSettings) {
    if (!existingSettings.cleanSlateV1) {
      await db.transaction(
        "rw",
        [
          db.cards,
          db.assets,
          db.sessions,
          db.messages,
          db.lorebooks,
          db.regexScripts,
          db.personas,
          db.promptPresets,
          db.apiPresets,
          db.settings,
        ],
        async () => {
          // Remove old built-in demo cards only if still tagged source="builtin"
          for (const cid of LEGACY_DEMO_CARD_IDS) {
            const c = await db.cards.get(cid);
            if (c && c.source === "builtin") {
              await db.cards.delete(cid);
            }
          }
          await db.assets.bulkDelete(LEGACY_DEMO_ASSET_IDS);
          for (const sid of LEGACY_DEMO_SESSION_IDS) {
            await db.sessions.delete(sid);
            await db.messages.where("sessionId").equals(sid).delete();
          }
          await db.lorebooks.bulkDelete(LEGACY_DEMO_LOREBOOK_IDS);
          await db.regexScripts.bulkDelete(LEGACY_DEMO_REGEX_IDS);

          // Remove unused extra channel presets (Anthropic direct / DeepSeek / duplicate Sonnet)
          // ONLY when their apiKey is empty so user keys are never lost
          for (const aid of LEGACY_EXTRA_API_IDS) {
            const p = await db.apiPresets.get(aid);
            if (p && !p.apiKey.trim()) {
              await db.apiPresets.delete(aid);
            }
          }

          // Ensure at least one clean OpenRouter preset exists
          const remainingApi = await db.apiPresets.toArray();
          let activePresetId = existingSettings.activePresetId;
          if (remainingApi.length === 0) {
            const cleanOr = createCleanOpenRouterPreset(now);
            await db.apiPresets.put(cleanOr);
            activePresetId = cleanOr.id;
          } else if (!remainingApi.some((p) => p.id === activePresetId)) {
            activePresetId = remainingApi[0].id;
          }

          // Reset untouched built-in prompt preset & persona to pure blank
          const oldPrompt = await db.promptPresets.get(DEFAULT_PROMPT_PRESET_ID);
          if (oldPrompt && oldPrompt.name.includes("Atelier Furry 长篇叙事")) {
            await db.promptPresets.put(createCleanPromptPreset(now));
          }
          const oldPersona = await db.personas.get(DEFAULT_PERSONA_ID);
          if (oldPersona && oldPersona.name === "林澈" && oldPersona.description.includes("雾港议会")) {
            await db.personas.put(createCleanPersona(now));
          }

          await db.settings.put({
            ...existingSettings,
            activePresetId,
            workshopTag: existingSettings.workshopTag || "atelier-furry",
            blockedAuthors: existingSettings.blockedAuthors || [],
            displayCurrency: existingSettings.displayCurrency || "EUR",
            currencyRates: existingSettings.currencyRates || { ...DEFAULT_CURRENCY_RATES },
            showMessageCostBar: existingSettings.showMessageCostBar ?? true,
            modelPriceTable: existingSettings.modelPriceTable?.length
              ? existingSettings.modelPriceTable
              : DEFAULT_MODEL_PRICE_TABLE,
            smallModelConfig: existingSettings.smallModelConfig || {
              ...DEFAULT_SMALL_MODEL_CONFIG,
            },
            contentRating: existingSettings.contentRating || "12+",
            cleanSlateV1: true,
          });
        }
      );
    }
    // Only for connections that version 3 left behind. Later the player may have
    // chosen a short reply or a cache of one hour, and that has to stay.
    if (existingSettings.welcomeDone) return;
    // Tidy legacy default preset titles and repair old broken provider slug ("Google Vertex")
    // across ALL OpenRouter presets without ever touching the user's API key or chosen model
    const allApiPresets = await db.apiPresets.toArray();
    for (const p of allApiPresets) {
      const hasBrokenLegacyVertex =
        Array.isArray(p.openRouterProviders) &&
        p.openRouterProviders.some((prov) => /^google\s*vertex$/i.test(prov));
      const hasLegacy1hCache = p.protocol === "openrouter" && p.cacheTtl === "1h";
      const hasLegacyLowMaxTokens = !p.maxTokens || p.maxTokens <= 3072;
      const needsNameFix = p.id === DEFAULT_API_OPENROUTER_ID && p.name.includes("Claude Opus 4.6");
      if (hasBrokenLegacyVertex || needsNameFix || hasLegacy1hCache || hasLegacyLowMaxTokens) {
        await db.apiPresets.put({
          ...p,
          name: needsNameFix ? "OpenRouter" : p.name,
          shortLabel:
            needsNameFix && p.model.includes("opus-4.6")
              ? "Opus 4.6"
              : p.shortLabel || "OpenRouter",
          model:
            p.model === "anthropic/claude-opus-4"
              ? "anthropic/claude-opus-4.6"
              : p.model,
          maxTokens: hasLegacyLowMaxTokens ? 8192 : p.maxTokens,
          openRouterPureLock: hasBrokenLegacyVertex ? false : p.openRouterPureLock,
          openRouterProviders: hasBrokenLegacyVertex
            ? ["Google", "Amazon Bedrock", "Anthropic"]
            : p.openRouterProviders,
          cacheTtl: hasLegacy1hCache ? "5m" : p.cacheTtl,
          updatedAt: now,
        });
      }
    }
    return;
  }

  const cleanPersona = createCleanPersona(now);
  const cleanPromptPreset = createCleanPromptPreset(now);
  const cleanOpenRouter = createCleanOpenRouterPreset(now);

  const settings: AppSettings = {
    id: "singleton",
    theme: "light",
    uiMode: "simple",
    activePresetId: cleanOpenRouter.id,
    activePromptPresetId: cleanPromptPreset.id,
    activePersonaId: cleanPersona.id,
    discoverBlurCovers: false,
    allowEnglishThinkingGlobal: false,
    workshopTag: "atelier-furry",
    blockedAuthors: [],
    displayCurrency: "EUR",
    currencyRates: { ...DEFAULT_CURRENCY_RATES },
    showMessageCostBar: true,
    modelPriceTable: DEFAULT_MODEL_PRICE_TABLE,
    smallModelConfig: { ...DEFAULT_SMALL_MODEL_CONFIG },
    contentRating: "12+",
    cleanSlateV1: true,
  };

  await db.transaction(
    "rw",
    [db.personas, db.promptPresets, db.apiPresets, db.settings],
    async () => {
      await db.personas.put(cleanPersona);
      await db.promptPresets.put(cleanPromptPreset);
      await db.apiPresets.put(cleanOpenRouter);
      await db.settings.put(settings);
    }
  );
}
