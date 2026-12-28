import { makeId } from "../../db/database";
import { detectProviderTemplate, PROVIDER_TEMPLATES, type ProviderTemplate } from "../../engine/provider-catalog";
import { saveApiPreset, selectApiPresetId } from "../../state/data";
import { selectApiPreset } from "../../state/selectors";
import { getState } from "../../state/store";
import type { ApiPreset, ApiProtocol } from "../../types/models";
import { tr } from "../../ui";

interface Words {
  name: () => string;
  about: () => string;
  /** Where a key is made */
  keyPage?: string;
  /** Official Coding Plan / billing / subscription page when offered */
  planPage?: string;
}

/** What a player has to know about a service. Addresses and models are in the engine's catalogue. */
const WORDS: Record<string, Words> = {
  openrouter: {
    name: () => "OpenRouter",
    about: () => tr("一个密钥用所有模型：Claude、Gemini、DeepSeek 等。", "One key for every model: Claude, Gemini, DeepSeek …"),
    keyPage: "https://openrouter.ai/settings/keys",
    planPage: "https://openrouter.ai/settings/credits",
  },
  venice: {
    name: () => "Venice.ai",
    about: () => tr("主打隐私保护与零数据留存（ZDR），兼容 OpenAI 格式的文本与生图 API。", "Privacy-first ZDR API with OpenAI-compatible text and image models (FLUX, etc.)."),
    keyPage: "https://venice.ai/settings/api",
  },
  deepseek: {
    name: () => "DeepSeek",
    about: () => tr("国内直连，中文好，便宜。", "Good Chinese, very cheap, reachable from China."),
    keyPage: "https://platform.deepseek.com/api_keys",
    planPage: "https://platform.deepseek.com/top_up",
  },
  google_gemini: {
    name: () => "Google Gemini",
    about: () => tr("有免费额度，适合先试试。国内需要代理。", "Has a free allowance, good for a first try."),
    keyPage: "https://aistudio.google.com/apikey",
    planPage: "https://aistudio.google.com/app/plan_information",
  },
  anthropic_official: {
    name: () => "Anthropic",
    about: () => tr("Claude 官方。文笔最细，国内需要代理。", "Claude from its maker. The finest prose."),
    keyPage: "https://console.anthropic.com/settings/keys",
    planPage: "https://console.anthropic.com/settings/billing",
  },
  openai_official: {
    name: () => "OpenAI",
    about: () => tr("GPT 官方。国内需要代理。", "GPT from its maker."),
    keyPage: "https://platform.openai.com/api-keys",
    planPage: "https://platform.openai.com/settings/organization/billing/overview",
  },
  xai_grok: {
    name: () => "xAI Grok",
    about: () => tr("限制少，角色个性强。国内需要代理。", "Few refusals, strong characters."),
    keyPage: "https://console.x.ai/",
  },
  zhipu_coding: {
    name: () => tr("智谱 GLM", "Zhipu GLM"),
    about: () => tr("国内直连，有包月套餐。", "Reachable from China, with a monthly plan."),
    keyPage: "https://open.bigmodel.cn/usercenter/apikeys",
    planPage: "https://open.bigmodel.cn/finance/overview",
  },
  aliyun_coding: {
    name: () => tr("阿里云百炼", "Alibaba Bailian"),
    about: () => tr("通义千问、DeepSeek、Kimi，有包月套餐。", "Qwen, DeepSeek and Kimi, with a monthly plan."),
    keyPage: "https://bailian.console.aliyun.com/?tab=model#/api-key",
    planPage: "https://bailian.console.aliyun.com/",
  },
  volc_coding: {
    name: () => tr("火山方舟", "Volcengine Ark"),
    about: () => tr("豆包和 DeepSeek，有包月套餐。", "Doubao and DeepSeek, with a monthly plan."),
    keyPage: "https://console.volcengine.com/ark",
  },
  siliconflow: {
    name: () => tr("硅基流动", "SiliconFlow"),
    about: () => tr("许多开源模型，国内直连。", "Many open models, reachable from China."),
    keyPage: "https://cloud.siliconflow.cn/account/ak",
  },
  kimi: {
    name: () => "Kimi",
    about: () => tr("月之暗面官方，能记很长的故事。", "From Moonshot. Holds very long stories."),
    keyPage: "https://platform.moonshot.cn/console/api-keys",
    planPage: "https://platform.moonshot.cn/console/pay",
  },
  minimax: {
    name: () => "MiniMax",
    about: () => tr("角色对话自然，情绪饱满。", "Natural, warm dialogue."),
    keyPage: "https://platform.minimaxi.com/user-center/basic-information/interface-key",
    planPage: "https://platform.minimaxi.com/user-center/payment/balance",
  },
  custom_openai_relay: {
    name: () => tr("别的服务或中转站", "Another service or relay"),
    about: () => tr("凡是和 OpenAI 兼容的都行，要填它的地址。", "Anything compatible with OpenAI. Needs its address."),
  },
  ollama_local: {
    name: () => tr("自己电脑上的模型", "A model on your own computer"),
    about: () => tr("Ollama 或 LM Studio。不花钱，也不用密钥。", "Ollama or LM Studio. Free, and no key needed."),
    keyPage: "https://ollama.com/download",
  },
};

export type Service = ProviderTemplate & { title: string; about: string; keyPage?: string; planPage?: string };

const describe = (template: ProviderTemplate): Service => {
  const words = WORDS[template.id];
  return {
    ...template,
    title: words?.name() ?? template.shortName,
    about: words?.about() ?? template.desc,
    keyPage: words?.keyPage ?? (template.billingUrl || undefined),
    planPage: words?.planPage,
  };
};

export const listServices = (): Service[] => PROVIDER_TEMPLATES.map(describe);

/** The ones that suit most people: first who wants every model, then who has to stay in the country, then who wants to try. */
export const FIRST_SERVICES = ["openrouter", "deepseek", "google_gemini"];

export function serviceOf(preset: ApiPreset | null): Service | null {
  const template = detectProviderTemplate(preset);
  return template && describe(template);
}

/** An address the player has to give: the service has none of its own. */
export const needsAddress = (service: Service | null): boolean =>
  !service || service.id === "custom_openai_relay" || service.id === "ollama_local";

const cachesPrompts = (protocol: ApiProtocol) => protocol === "openrouter" || protocol === "anthropic";

const settingsOf = (service: Service) => ({
  name: service.title,
  providerId: service.id,
  protocol: service.protocol,
  // Not the example of the catalogue: the key would go to an address nobody chose.
  baseUrl: service.id === "custom_openai_relay" ? "" : service.baseUrl,
  billingUrl: "",
  model: service.defaultModel,
  shortLabel: service.defaultShortLabel,
  cachedModels: [],
  openRouterPureLock: false,
  openRouterProviders: service.protocol === "openrouter" ? ["Google", "Amazon Bedrock", "Anthropic"] : [],
  enablePromptCaching: cachesPrompts(service.protocol),
  enableGeminiFlex: false,
});

const newPreset = (service: Service): ApiPreset => ({
  id: makeId("api"),
  apiKey: "",
  temperature: 0.85,
  topP: 0.95,
  maxTokens: 8192,
  cacheTtl: "5m",
  thinkingEffort: "off",
  allowEnglishThinking: false,
  updatedAt: Date.now(),
  ...settingsOf(service),
});

async function use(preset: ApiPreset): Promise<void> {
  await saveApiPreset(preset);
  await selectApiPresetId(preset.id);
}

/** Returns an existing saved connection matching this service, if any (preferring one that already has a key). */
export function existingConnectionFor(service: Service): ApiPreset | undefined {
  const same = getState().apiPresets.filter((p) => serviceOf(p)?.id === service.id);
  return same.find((p) => Boolean(p.apiKey.trim())) ?? same[0];
}

/**
 * Makes a service the one in use ONLY after the user explicitly confirms.
 * An existing connection for that service is reused without touching its key.
 * A previously saved connection (especially one with a key) is NEVER overwritten or deleted.
 */
export async function chooseService(service: Service): Promise<void> {
  const current = selectApiPreset(getState());
  if (serviceOf(current)?.id === service.id) return;
  const known = existingConnectionFor(service);
  if (known) return selectApiPresetId(known.id);
  await use(newPreset(service));
}

export const addConnection = (service: Service): Promise<void> => {
  const same = getState().apiPresets.filter((p) => serviceOf(p)?.id === service.id).length;
  const preset = newPreset(service);
  return use(same ? { ...preset, name: `${preset.name} ${same + 1}` } : preset);
};

export const copyConnection = (preset: ApiPreset): Promise<void> =>
  use({ ...preset, id: makeId("api"), name: tr(`${preset.name} 副本`, `${preset.name} copy`), updatedAt: Date.now() });

/** What an address and a model are when the protocol is changed by hand. */
export const PROTOCOLS: ReadonlyArray<{ value: ApiProtocol; label: string; baseUrl: string; model?: string }> = [
  { value: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "anthropic/claude-sonnet-5.5" },
  { value: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1" },
  { value: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", model: "claude-fable-5.2" },
  { value: "gemini", label: "Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-4-neon" },
];

export function protocolPatch(protocol: ApiProtocol): Partial<ApiPreset> {
  const { baseUrl, model } = PROTOCOLS.find((p) => p.value === protocol) ?? PROTOCOLS[0];
  return {
    protocol,
    baseUrl,
    // The old service no longer fits, and would give the wrong models.
    providerId: undefined,
    cachedModels: [],
    enablePromptCaching: cachesPrompts(protocol),
    ...(model ? { model, shortLabel: undefined } : {}),
  };
}

/** Which model a connection uses, in a few letters. */
export const modelName = (preset: ApiPreset): string =>
  serviceOf(preset)?.models.find((m) => m.id === preset.model)?.shortLabel ??
  (preset.model.split("/").pop() || tr("没有选模型", "no model"));
