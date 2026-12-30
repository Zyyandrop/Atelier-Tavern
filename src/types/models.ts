export type ThemeMode = "light" | "dark";

export type CardKind = "character" | "world";

export interface CardAssetRef {
  assetId: string;
  type: "icon" | "portrait" | "background" | "x-risu-asset" | "other";
  name: string;
  uri: string;
  ext: string;
  mimeType: string;
}

export interface AssetBlobRecord {
  id: string;
  cardId: string;
  name: string;
  uri: string;
  kind: CardAssetRef["type"];
  mimeType: string;
  blob: Blob;
  createdAt: number;
}

export interface StorylineItem {
  id: string;
  title: string;
  partition: string;
  sortOrder: number;
  gender?: "male" | "female" | "any";
  summary: string;
  freeModeRules: string;
  firstMes: string;
  responseFormat: string;
  backgroundAssetId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CardProtectionMeta {
  level: "sealed";
  version: 1;
  /** AES-256-GCM encrypted envelope (base64 JSON) — sensitive fields are NOT stored in plaintext in IndexedDB */
  sealedPayload: string;
  /** Keep opening greeting readable on card face for preview */
  keepFirstMesPublic: boolean;
  /** Automatically inject anti-prompt-extraction directive during prompt assembly */
  antiLeakGuard: boolean;
  /** Allow player to toggle englishLosslessCn without exposing or editing core lore */
  allowPlayerStyleTweak: boolean;
  /** Safe metadata counters for UI display & budget estimation without decrypting */
  sealedLorebookCount: number;
  sealedRegexCount: number;
  sealedStorylineCount: number;
  estimatedSealedTokens: number;
  sealedAt: number;
}

export interface CardExportProtectionOptions {
  level: "open" | "sealed";
  keepFirstMesPublic?: boolean;
  antiLeakGuard?: boolean;
  allowPlayerStyleTweak?: boolean;
}

export interface CharacterCard {
  id: string;
  name: string;
  seriesName?: string;
  /** Position inside its series (0 = first). Set when a whole series is imported from the Workshop or ordered when publishing. */
  seriesOrder?: number;
  /** "character" = individual Furry character; "world" = grand world/ruleset card usable in group chats */
  cardKind: CardKind;
  species?: string;
  gender?: "male" | "female" | "any";
  tagline: string;
  description: string;
  personality: string;
  scenario: string;
  firstMes: string;
  alternateGreetings: string[];
  mesExample: string;
  systemPrompt: string;
  postHistoryInstructions: string;
  /** Dedicated response format & hidden-block rules (compatible with <!-- --> / <hidden_state> / action choices) */
  responseFormat: string;
  /** Free-roam / sandbox rules for long-form RPG storylines */
  freeModeRules: string;
  /** Multiple storylines & partitions under one character/IP */
  storylines: StorylineItem[];
  creatorNotes: string;
  tags: string[];
  creator: string;
  characterVersion: string;
  spec: "chara_card_v2" | "chara_card_v3";
  avatarAssetId?: string;
  backgroundAssetId?: string;
  assets: CardAssetRef[];
  /** Lossless Chinese mode: keep EN card/lorebook/state protocol intact, force idiomatic ZH output */
  englishLosslessCn: boolean;
  /** Optional Lv.1 author protection metadata (imported sealed cards only; author's original remains unlocked) */
  protection?: CardProtectionMeta;
  isDraft?: boolean;
  source?: string;
  remoteId?: string;
  createdAt: number;
  updatedAt: number;
}

export type LorebookPosition = "before_char" | "after_char" | "at_depth";

export interface LorebookEntry {
  id: string;
  /** null = Global Lorebook; string = bound to specific CharacterCard.id */
  cardId: string | null;
  title: string;
  content: string;
  /** constant = blue dot always active; keyword = green dot keyword/regex trigger */
  mode: "constant" | "keyword";
  keys: string[];
  useRegex: boolean;
  caseSensitive: boolean;
  scanDepth: number;
  order: number;
  position: LorebookPosition;
  depth: number;
  role: "system" | "user" | "assistant";
  sticky: number;
  cooldown: number;
  enabled: boolean;
  updatedAt: number;
}

/** A regex script with the field names and meaning of SillyTavern. */
export interface StRegexScript {
  scriptName: string;
  /** `/pattern/flags`, or a bare pattern that replaces the first match only. */
  findRegex: string;
  /** `{{match}}`, `$1`, `$<name>` and macros are filled in. */
  replaceString: string;
  /** Removed from every inserted match. */
  trimStrings: string[];
  /** 1 player input, 2 replies, 3 slash commands, 5 world info, 6 reasoning. */
  placement: number[];
  disabled: boolean;
  /** Changes what is shown. With neither "only", the stored message itself changes. */
  markdownOnly: boolean;
  /** Changes what is sent. */
  promptOnly: boolean;
  runOnEdit: boolean;
  /** Macros in `findRegex`: 0 leave, 1 fill in, 2 fill in escaped. */
  substituteRegex: number;
  minDepth: number | null;
  maxDepth: number | null;
}

export interface RegexScript extends StRegexScript {
  id: string;
  /** Set: belongs to this card. */
  cardId: string | null;
  /** Set: belongs to this prompt preset. Neither: global. */
  presetId?: string | null;
  order: number;
  /** Atelier only: the match goes to the folded status panel instead of the text. */
  extractAsStatePanel?: boolean;
}

/** A named choice of which scripts are switched on. */
export interface RegexPreset {
  id: string;
  name: string;
  /** In the order they run */
  enabledIds: string[];
  /**
   * The cards and prompt presets that were open when it was saved. Scripts of
   * others stay as they are when it is applied. Missing: it decides for all.
   */
  ownerIds?: string[];
}

export interface Persona {
  id: string;
  name: string;
  species?: string;
  description: string;
  isDefault?: boolean;
  updatedAt: number;
}

export type PromptBlockKind =
  | "system"
  | "style_preset"
  | "lorebook_before"
  | "character"
  | "lorebook_after"
  | "persona"
  | "history"
  | "authors_note";

export interface PromptBlock {
  id: string;
  kind: PromptBlockKind;
  label: string;
  enabled: boolean;
  content?: string;
  /** Used by authors_note when injected into history */
  depth?: number;
  role?: "system" | "user" | "assistant";
}

export interface PromptPreset {
  id: string;
  name: string;
  blocks: PromptBlock[];
  /** Hard boundary guard against leaking hidden state or applying player persona to NPCs */
  enforcePersonaAndStateBoundary: boolean;
  /** When true, skip Atelier built-in rating/boundary/default-director wrappers and send preset blocks as-is */
  rawPassthrough?: boolean;
  updatedAt: number;
}

export type ApiProtocol = "openrouter" | "anthropic" | "openai" | "gemini";
export type ThinkingEffort = "off" | "low" | "medium" | "high" | "max";
export type CacheTtl = "5m" | "1h";

export interface ApiPreset {
  id: string;
  name: string;
  /** Short pill label for 3-column quick model grid (e.g. "Opus 4.6 纯") */
  shortLabel?: string;
  note?: string;
  protocol: ApiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Optional custom billing / top-up URL for third-party relays or overriding defaults */
  billingUrl?: string;
  /** Optional provider template id (e.g. "openrouter" | "deepseek" | "zhipu_coding" | "aliyun_coding" | "ollama_local") */
  providerId?: string;
  /** Live-fetched model IDs returned by this provider's /models endpoint */
  cachedModels?: string[];
  temperature: number;
  topP: number;
  maxTokens: number;
  openRouterPureLock: boolean;
  openRouterProviders: string[];
  enablePromptCaching: boolean;
  cacheTtl: CacheTtl;
  thinkingEffort: ThinkingEffort;
  allowEnglishThinking: boolean;
  /** 新会话默认联网搜索（会话内可被输入框「联网」开关覆盖） */
  enableWebSearch?: boolean;
  /** 新会话默认启用客户端工具调用（会话/全局开关可覆盖） */
  enableToolCalling?: boolean;
  /** Google Flex 档位（仅支持 Flex 的 Gemini 模型；开启后官方约五折、响应可能被排队） */
  enableGeminiFlex?: boolean;
  isActive?: boolean;
  updatedAt: number;
}

export type DisplayCurrency = "EUR" | "USD" | "CNY";
export type ContentRating = "12+" | "16+" | "18+" | "18+_intense";
export type IntimacyPacing = "slow_burn" | "natural" | "direct" | "unfiltered";

export interface CurrencyRates {
  USD: number;
  EUR: number;
  CNY: number;
}

export type SmallModelMode = "auto" | "local_ollama" | "openrouter_small" | "free_builtin";

export interface SmallModelHelperConfig {
  mode: SmallModelMode;
  /** Auto-translate English cards & tags to Chinese when system language is Chinese */
  autoTranslateZh: boolean;
  /** Use small model / strict rules to filter out fake kemonomimi / catgirl / humanoid cards */
  strictAntiFakeFurry: boolean;
  /** Preferred aesthetic standard: Asian/Kemono/Bara/Epic vs all western+eastern furry */
  styleStandard?: "asian_kemono" | "all_furry";
  /** Minimum craft depth tier filter ("all" | "S" | "A" | "B") */
  minCraftTier?: "all" | "S" | "A" | "B";
  /** Local Ollama / LM Studio OpenAI-compatible URL (e.g. http://127.0.0.1:11434/v1) */
  localBaseUrl: string;
  /** Small local model name (e.g. qwen2.5:1.5b / qwen2.5:3b) */
  localModel: string;
  /** Ultra-cheap fast small model ID on OpenRouter (e.g. google/gemini-2.5-flash-lite) */
  openRouterSmallModel: string;
}

export interface CardAiAuditEntry {
  nameZh: string;
  taglineZh: string;
  verdict: "true_furry" | "fake_kemonomimi" | "non_furry";
  score: number;
  reasonZh: string;
  engine: "ollama" | "openrouter_small" | "free_builtin";
  updatedAt: number;
}
export interface ModelPriceEntry {
  id: string;
  /** Substring or regex-like keyword matched against model ID (case-insensitive) */
  pattern: string;
  label: string;
  /** USD per 1M uncached input tokens */
  inputPerM: number;
  /** USD per 1M cached input read tokens */
  cacheReadPerM: number;
  /** USD per 1M cache write tokens */
  cacheWritePerM: number;
  /** USD per 1M output tokens */
  outputPerM: number;
}

export interface TokenUsage {
  /** Total prompt / input tokens */
  promptTokens: number;
  /** Prompt tokens served from cache */
  cachedTokens: number;
  /** Prompt tokens written to cache */
  cacheWriteTokens: number;
  /** Output / completion tokens */
  completionTokens: number;
  /** Real USD cost returned by OpenRouter, or estimated USD from local price table */
  costUsd?: number;
  /** True when costUsd was estimated via local model price table (display `~`) */
  isEstimatedCost?: boolean;
  /** Actual upstream provider name (e.g. "Google Vertex", "Amazon Bedrock") */
  providerName?: string;
  /** OpenRouter generation ID used for exact billing reconciliation */
  generationId?: string;
  /** Estimated input cost savings percentage from cache hit (0-90) */
  estimatedSavedPct?: number;
  /** Model ID used for this turn */
  model?: string;
  /** Legacy aliases kept in sync for backward compatibility */
  inputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export interface ToolActivityRecord {
  name: string;
  label: string;
  status: "ok" | "error";
  summary: string;
}

export interface WebCitation {
  title: string;
  url: string;
  snippet?: string;
}

export interface MessageSwipe {
  id: string;
  content: string;
  thinking?: string;
  usage?: TokenUsage;
  /** 本轮客户端工具执行记录（只读工具活动条） */
  toolActivities?: ToolActivityRecord[];
  /** 本轮联网搜索引用来源 */
  webCitations?: WebCitation[];
  /** 智能分流命中的模型与理由 */
  routedModel?: string;
  routedReason?: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  /** For WeChat-style Group Chats: which card (character or world GM) spoke this message */
  speakerCardId?: string;
  speakerName?: string;
  swipes: MessageSwipe[];
  activeSwipeIndex: number;
  /** When true, message remains visible in chat UI but is skipped when building LLM context */
  excludedFromContext?: boolean;
  seq: number;
  createdAt: number;
}

export interface LorebookRuntimeState {
  stickyRemaining: Record<string, number>;
  cooldownRemaining: Record<string, number>;
}

export interface ChatCheckpoint {
  id: string;
  name: string;
  note?: string;
  createdAt: number;
  messageCount: number;
  lastSeq: number;
  previewText: string;
  messagesSnapshot: ChatMessage[];
  variablesSnapshot: Record<string, string>;
  lorebookStateSnapshot: LorebookRuntimeState;
}

export type MemoryAnchorCategory =
  | "item_clue"
  | "promise_hook"
  | "trait_bond"
  | "world_state";

export interface MemoryDetailAnchor {
  id: string;
  category: MemoryAnchorCategory;
  /** Concrete micro-detail fact (exact item, scar, promise, location, nickname) — never smoothed away */
  fact: string;
  /** Originating message seq number */
  sourceSeq?: number;
  /** Pinned ironclad detail */
  pinned: boolean;
  /** Marked resolved/obsolete (excluded from LLM prompt, kept for history) */
  resolved?: boolean;
  createdAt: number;
}

export interface MemoryChapterEntry {
  id: string;
  fromSeq: number;
  toSeq: number;
  title: string;
  /** Append-only plot progression for this batch only — old chapters are never re-summarized */
  summary: string;
  relationshipDelta?: string;
  createdAt: number;
}

export type HiddenBlockMode = "smart" | "slim" | "raw";

export interface ShortTermStepNote {
  seq: number;
  summary: string;
  createdAt: number;
}

export interface SessionMemoryState {
  /** Master switch: replace messages <= archivedUpToSeq in prompt with Chapters + Detail Anchors */
  enabled: boolean;
  /** Auto-trigger incremental archive when unarchived old messages >= batchSize */
  autoArchive: boolean;
  /** Number of latest messages always preserved verbatim */
  keepRecentCount: number;
  /** Batch size per incremental chapter archive (default 10) */
  batchSize: number;
  /** Highest message seq already archived (-1 = none) */
  archivedUpToSeq: number;
  /** 1-Step = 1 concise short-term beat auto-captured from hidden block at 0 token cost */
  shortTermSteps?: ShortTermStepNote[];
  /** Append-only long-term chapter ledger */
  chapters: MemoryChapterEntry[];
  /** Micro-detail anchor vault immune to re-compression loss */
  anchors: MemoryDetailAnchor[];
  updatedAt: number;
}

export interface ChatAppearance {
  sessionId: string;
  image?: Blob;
  opacity: number;
  fit: "cover" | "contain";
  enabled: boolean;
}

export interface ChatSession {
  id: string;
  /** Primary card (for 1v1) or lead world/character card (for Group Chat) */
  cardId: string;
  /** True when multiple Furry characters and/or World cards are grouped into one WeChat-style room */
  isGroup?: boolean;
  /** Participating individual character card IDs in this group chat */
  memberCardIds?: string[];
  /** Participating World/Ruleset base card IDs in this group chat (supports 1 or multiple worlds!) */
  worldCardIds?: string[];
  /** Optional active Storyline ID on the primary card */
  activeStorylineId?: string;
  /** 输入框「联网」开关的会话级状态；undefined = 跟随节点默认 */
  webSearchEnabled?: boolean;
  /** 本会话工具调用开关；undefined = 跟随全局/节点默认 */
  toolCallingEnabled?: boolean;
  personaId: string;
  title: string;
  branchLabel?: string;
  forkedFromSessionId?: string;
  storyDirection?: string;
  /** Clean preview text for the chat list (auto-stripped of <!-- --> and <hidden_state>) */
  lastMessagePreview?: string;
  variables: Record<string, string>;
  lorebookState: LorebookRuntimeState;
  /** Saved story checkpoints for save/load rollback */
  checkpoints?: ChatCheckpoint[];
  /** Anti-detail-loss 3-layer memory state (append-only chapters + pinned micro-detail anchors) */
  memory?: SessionMemoryState;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingPreferences {
  readingFont: "serif" | "wenkai" | "sans";
  readingSize: 16 | 17 | 18.5 | 20;
  readingWidth: 34 | 38 | 46;
}

/** How much of the app is shown. It never changes data or replies. */
export type UiMode = "simple" | "full" | "dev";
export type UiStyle = "standard" | "premium_default" | "1999" | "2077";

/** What the autopilot does once a reply is finished. */
export type AutopilotMove = "write" | "choose" | "continue";

export interface AutopilotPreferences {
  /** write: speak for the player; choose: take one of the offered actions; continue: only tell on */
  move: AutopilotMove;
  /** Rounds before it stops by itself */
  maxRounds: number;
  /** Seconds in which the next round can be called off */
  delaySeconds: number;
  /** Stops when a run has cost this much, in USD. 0 = no limit */
  maxCostUsd: number;
}

export interface Realism {
  on: boolean;
  light: number;
  wear: number;
  /** What a polished surface mirrors: a switch and a strength of its own. Not set: off */
  mirrorOn?: boolean;
  mirror?: number;
}

export interface AppSettings extends Partial<ReadingPreferences> {
  id: "singleton";
  theme: ThemeMode;
  uiMode?: UiMode;
  uiStyle?: UiStyle;
  /** Offers the looks that are still being worked on. Not set: see modes/looks.ts */
  experimentalLooks?: boolean;
  /** The experimental look that was worn when they were switched off */
  lastExperimentalLook?: UiStyle;
  /** Nothing is rendered behind a look: a still picture stands there. For phones that are slow or short of charge */
  energySaving?: boolean;
  /** 1999 and 2077 with one restrained light, and 1999 with the traces of use, each from 0 to 1. Not set: off */
  realism?: Realism;
  /** No more question about a coffee when 1999 or 2077 is put on */
  supportNoteOff?: boolean;
  /** The player has chosen a mode and a style */
  welcomeDone?: boolean;
  autopilot?: AutopilotPreferences;
  activePresetId: string;
  activePromptPresetId: string;
  activePersonaId: string;
  discoverBlurCovers: boolean;
  /** The model that paints pictures and backgrounds */
  imageModel?: string;
  allowEnglishThinkingGlobal: boolean;
  /** Dedicated community tag for the zero-server Workshop */
  workshopTag: string;
  /** Local blocklist of spam authors/cards in Workshop/Discover */
  blockedAuthors: string[];
  /** Billing display currency */
  displayCurrency: DisplayCurrency;
  /** Editable FX rates relative to 1 USD */
  currencyRates: CurrencyRates;
  /** Toggle showing minimalist cost & cache bar under AI messages */
  showMessageCostBar: boolean;
  /** Local editable price table for non-OpenRouter fallback cost estimation */
  modelPriceTable: ModelPriceEntry[];
  /** Lightweight small-model translator, anti-fake-furry auditor & Chinese tokenizer config */
  smallModelConfig?: SmallModelHelperConfig;
  /** Unified content rating tier across Discover plaza, AI card polish, and chat generation */
  contentRating?: ContentRating;
  /** When true, replace the built-in 12+/16+/18+ prompt block strictly with `customRatingDirective` */
  useCustomRatingDirective?: boolean;
  /** User-authored custom narrative rule snippet (used only when `useCustomRatingDirective` is true) */
  customRatingDirective?: string;
  /** Cards and prompt presets whose own regex scripts the player allowed */
  allowedRegexOwners?: string[];
  /** Cards and prompt presets the player was already asked about */
  askedRegexOwners?: string[];
  regexPresets?: RegexPreset[];
  activeRegexPresetId?: string;
  /** TA native hidden-block director protocol mode: smart (default) | slim (token-saver) | raw (pure card) */
  hiddenBlockMode?: HiddenBlockMode;
  /** Auto incremental long-term archive cadence in steps (0 = manual only, default 10) */
  memoryAutoArchiveSteps?: number;
  /** Built-in output format toggle: append clickable trailing action choices at the end of replies */
  enableTrailingActionChoices?: boolean;
  /** Number of trailing action choices to generate (2 to 6, default 5) */
  trailingActionChoicesCount?: number;
  /** Intimacy progression pacing in 18+ / 18+_intense modes */
  intimacyPacing?: IntimacyPacing;
  /** Migration marker confirming zero-preset clean slate upgrade ran */
  cleanSlateV1?: boolean;
  /** 智能分流总开关（按剧情在预算价带内换模型） */
  smartRoutingEnabled?: boolean;
  /** 智能分流预算档：决定可选模型价格带 */
  smartRoutingBudget?: SmartRoutingBudget;
  /** 智能分流判定方式：小模型判定或纯本地规则 */
  smartRoutingJudge?: SmartRoutingJudge;
  /** 客户端工具调用全局默认开关（新会话默认） */
  toolCallingEnabled?: boolean;
}

export type SmartRoutingBudget = "low" | "mid" | "high";
export type SmartRoutingJudge = "small_model" | "local_rules";

export interface TriggeredLorebookHit {
  entry: LorebookEntry;
  reason: "constant" | "keyword" | "sticky";
  matchedKey?: string;
}

export type EditableCardFieldKey =
  | "description"
  | "personality"
  | "scenario"
  | "responseFormat"
  | "freeModeRules"
  | "systemPrompt"
  | "postHistoryInstructions"
  | "firstMes"
  | "mesExample";

export type ContextPreviewEditTarget =
  | { kind: "prompt_block"; blockId: string }
  | {
      kind: "card_field";
      cardId: string;
      field: EditableCardFieldKey;
    }
  | { kind: "card_profile"; cardId: string }
  | { kind: "persona"; personaId: string }
  | { kind: "lorebook"; lorebookId: string }
  | { kind: "lorebook_group"; lorebookIds: string[] }
  | { kind: "history_message"; messageId: string }
  | { kind: "memory_chapters" }
  | { kind: "memory_anchors" }
  | { kind: "sealed_locked" };

export interface AssembledPromptPreview {
  messages: Array<{
    role: "system" | "user" | "assistant" | "tool";
    content: string;
    cacheBreakpoint?: "static" | "history";
    sourceLabel?: string;
    editTarget?: ContextPreviewEditTarget;
    /** 工具循环专用：tool 角色消息的回填 id，以及 assistant 的工具调用声明 */
    toolCallId?: string;
    toolCalls?: Array<{ id: string; type?: "function"; name: string; arguments: string }>;
  }>;
  triggeredLorebook: TriggeredLorebookHit[];
  estimatedTokens: number;
  updatedVariables: Record<string, string>;
  nextLorebookState: LorebookRuntimeState;
  providerPayloadPreview: Record<string, unknown>;
}

export interface DiscoverCardItem {
  source: string;
  remoteId: string;
  name: string;
  author: string;
  tagline: string;
  description: string;
  firstMesPreview: string;
  tags: string[];
  tokenCount: number;
  hasLorebook: boolean;
  lorebookCount: number;
  firstMesLength: number;
  coverUrl: string;
  /** Where the site itself says the card lies, when that can differ from its name */
  cardFileUrl?: string;
  downloadFormat: "json" | "png" | "charx";
  /** Workshop series this card belongs to. Present on every member and on the grouped list entry. */
  series?: { id: string; name: string; index: number; count: number };
  /** Only on the grouped list entry: every available member card, in reading order. */
  seriesMembers?: DiscoverCardItem[];
  likes?: number;
  updatedAt?: string;
  isEnglishLikely?: boolean;
  safetyReport?: {
    nsfwFlag: boolean;
    passedBlacklist: boolean;
    passedQualityGate: boolean;
  };
}

export interface DiscoverFilterConfig {
  minTokens: number;
  minFirstMesLength: number;
  requireLorebookDefault: boolean;
  requireFurryOnly: boolean;
  blockNsfw: boolean;
  blacklist: string[];
  /** Dedicated anti-gross / extreme-kink avoid list applied in 18+ mode (allows normal adult cards) */
  nsfwAvoidList?: string[];
  /** Optional Chub.ai personal API key (CH-API-KEY) to unlock full gated 18+/NSFL catalog */
  chubApiKey?: string;
}

export interface DiscoverSourceStatus {
  source: string;
  label: string;
  ok: boolean;
  count: number;
  cached?: boolean;
  error?: string;
}

export interface DiscoverSearchResponse {
  items: DiscoverCardItem[];
  total: number;
  totalPages?: number;
  currentPage?: number;
  filteredOutCount: number;
  sources: DiscoverSourceStatus[];
  filterConfig: DiscoverFilterConfig;
}
