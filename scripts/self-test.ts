import assert from "node:assert/strict";
import http from "node:http";
import { strToU8 } from "fflate";
import {
  createFallbackPngBytes,
  embedCharaIntoPng,
  extractCharaFromPng,
  isPngBytes,
} from "../src/engine/png-codec";
import {
  buildCharxBytes,
  extractLorebookEntriesFromCardData,
  parseCharxBytes,
} from "../src/engine/charx-codec";
import { evaluateMacros } from "../src/engine/macros";
import { evaluateLorebooks } from "../src/engine/lorebook";
import { transformMessageForDisplay, stripHiddenForPreview } from "../src/engine/regex-pipeline";
import { assemblePrompt } from "../src/engine/prompt-assembler";
import {
  buildContentRatingDirective,
  formatFilterTagWithZh,
} from "../src/engine/content-rating";
import {
  isSealedCard,
  resolveRuntimeCardBundle,
  unsealCardPayload,
} from "../src/engine/card-crypto";
import { buildSealedV3CardJson } from "../src/engine/card-io";
import {
  buildHiddenBlockDirectorDirective,
  buildOfflineMemoryArchive,
  cardHasCustomHiddenDirector,
  createDefaultSessionMemory,
  extractMemoryDeltasFromReply,
  getTrailingActionChoiceSlots,
  getArchiveCandidateMessages,
  mergeReplyMemoryDeltas,
  selectActiveWindowMessages,
} from "../src/engine/memory-engine";
import { parseBulkLorebookText } from "../src/engine/lorebook-import";
import {
  createSseStreamParser,
  resolveToolUsageWithReconcile,
} from "../src/engine/llm-client";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatMoney,
  formatUsageBriefText,
  mergeTokenUsages,
  normalizeTokenUsage,
  resolveProviderBillingInfo,
} from "../src/engine/billing";
import {
  runHeuristicFurryAudit,
  tokenizeChineseFurryQuery,
  translateTagToZh,
} from "../src/engine/small-model-helper";
import {
  computeAsianKemonoAffinity,
  gradeCardCraft,
  isWesternCartoonOrKemonomimi,
} from "../src/engine/craft-grader";
import { prepareForwardedProxyBody } from "../server/routes/proxy";
import type {
  ApiPreset,
  CharacterCard,
  ChatMessage,
  LorebookEntry,
  Persona,
  PromptPreset,
  RegexScript,
} from "../src/types/models";

const API_BASE = process.env.API_BASE || "http://127.0.0.1:3847";

async function testPngAndCharxCodecs() {
  console.log("1) Testing PNG V2/V3 chunk codec & .charx (embeded:// + embedded:// + Risu customScripts)...");

  const sampleV3: Record<string, unknown> = {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: "Lyra of Ironhaven",
      description: "An archivist guarding the Clockwork Vault.",
      first_mes: "The vault door hums softly as {{user}} steps inside.",
      tags: ["fantasy", "mystery"],
      assets: [
        { type: "icon", uri: "embeded://assets/icon/main.png", name: "main", ext: "png" },
        { type: "background", uri: "embedded://assets/bg/vault.png", name: "vault", ext: "png" },
      ],
      character_book: {
        name: "Ironhaven Lore",
        entries: [
          {
            id: 1,
            name: "Vault Seal",
            keys: ["vault", "seal"],
            content: "The Clockwork Vault opens only during solar eclipse.",
            constant: false,
            enabled: true,
            insertion_order: 100,
            position: "before_char",
            extensions: { scan_depth: 5, sticky: 2, cooldown: 1 },
          },
        ],
      },
      extensions: {
        risuai: {
          customScripts: [
            {
              comment: "HUD Status Renderer",
              in: "\\[HUD:([^\\]]+)\\]",
              out: "<div class='hud-box'>$1</div>",
              type: "editdisplay",
              flag: "g",
              enabled: true,
            },
          ],
        },
      },
    },
  };

  // PNG roundtrip
  const basePng = createFallbackPngBytes();
  assert.equal(isPngBytes(basePng), true, "Fallback PNG must have valid signature");
  const embeddedPng = embedCharaIntoPng(basePng, sampleV3);
  const extracted = extractCharaFromPng(embeddedPng);
  assert.equal(extracted.spec, "ccv3");
  assert.equal((extracted.json.data as Record<string, unknown>).name, "Lyra of Ironhaven");

  // .charx roundtrip
  const charxBytes = buildCharxBytes(sampleV3, [
    { path: "assets/icon/main.png", bytes: basePng },
    { path: "assets/bg/vault.png", bytes: basePng },
    { path: "notes.txt", bytes: strToU8("extra") },
  ]);
  const parsedCharx = parseCharxBytes(charxBytes);
  assert.equal(parsedCharx.extractedAssets.length, 2, "Both embeded:// and embedded:// assets must extract");
  assert.equal(parsedCharx.risuRegexScripts.length, 1, "Risu customScripts must map to local regex");
  assert.equal(parsedCharx.risuRegexScripts[0].extractAsStatePanel, true, "HUD script auto-flagged for Shadow panel");
  const lbs = extractLorebookEntriesFromCardData(
    parsedCharx.rawCardJson.data as Record<string, unknown>,
    "card_test"
  );
  assert.equal(lbs.length, 1);
  assert.equal(lbs[0].sticky, 2);
  console.log("   PASS PNG V2/V3 & .charx roundtrip verified.");
}

async function testEnginePipeline() {
  console.log("2) Testing Macros, Lorebook (blue/green/@D/sticky/cooldown), Regex+<hidden_state>, Prompt Caching & Pure Lock...");

  // Macros
  const mRes = evaluateMacros(
    "{{setvar::trust::75}}Hello {{user}}, I am {{char}}. Trust={{getvar::trust}}. Pick={{random::alpha::beta}}.{{// hidden comment}}{{trim}}",
    { userName: "Lin", charName: "Elia", variables: {} }
  );
  assert.equal(mRes.variables.trust, "75");
  assert.match(mRes.text, /Hello Lin, I am Elia\. Trust=75\. Pick=(alpha|beta)\.$/);
  assert.equal(mRes.text.includes("{{"), false, "Unsupported macros must be silently cleaned");

  // Lorebook sticky & cooldown
  const entries: LorebookEntry[] = [
    {
      id: "e_const",
      cardId: "c1",
      title: "Constant World",
      content: "Mistport never sleeps.",
      mode: "constant",
      keys: [],
      useRegex: false,
      caseSensitive: false,
      scanDepth: 4,
      order: 100,
      position: "before_char",
      depth: 0,
      role: "system",
      sticky: 0,
      cooldown: 0,
      enabled: true,
      updatedAt: 0,
    },
    {
      id: "e_key",
      cardId: "c1",
      title: "Seventh Minute",
      content: "Seven minutes vanished from the tower clock.",
      mode: "keyword",
      keys: ["seventh minute", "clock"],
      useRegex: false,
      caseSensitive: false,
      scanDepth: 3,
      order: 90,
      position: "at_depth",
      depth: 1,
      role: "system",
      sticky: 1,
      cooldown: 1,
      enabled: true,
      updatedAt: 0,
    },
  ];

  // Turn 1: keyword matches -> triggers + sets sticky=1
  const t1 = evaluateLorebooks({
    entries,
    historyTexts: ["We inspected the clock."],
    prevState: { stickyRemaining: {}, cooldownRemaining: {} },
  });
  assert.equal(t1.hits.length, 2);
  assert.equal(t1.hits[1].reason, "keyword");
  assert.equal(t1.nextState.stickyRemaining["e_key"], 1);

  // Turn 2: keyword absent, sticky keeps it alive -> transitions to cooldown=1
  const t2 = evaluateLorebooks({
    entries,
    historyTexts: ["The rain continued."],
    prevState: t1.nextState,
  });
  assert.equal(t2.hits.length, 2);
  assert.equal(t2.hits[1].reason, "sticky");
  assert.equal(t2.nextState.cooldownRemaining["e_key"], 1);

  // Turn 3: keyword present again, but cooldown suppresses it
  const t3 = evaluateLorebooks({
    entries,
    historyTexts: ["The clock rang again."],
    prevState: t2.nextState,
  });
  assert.equal(t3.hits.length, 1, "Cooldown must suppress re-trigger");

  // Regex + <hidden_state>
  const scripts: RegexScript[] = [
    {
      id: "r1",
      cardId: "c1",
      name: "Clean double dash",
      pattern: "--",
      flags: "g",
      replacement: "——",
      scope: "display",
      enabled: true,
      order: 1,
    },
  ];
  const disp = transformMessageForDisplay(
    '<!--\n📚 Lorebook Index: 条目1\n📖 Plot Basis: 测试推演\n-->\nRain fell--quietly.\n\n1. Inspect the watch\n2. Ask Elia about the ledger\n\n<hidden_state><div class="s">HP: 95</div><style>.s{color:red}</style></hidden_state>',
    scripts
  );
  assert.equal(disp.cleanNarrative, "Rain fell——quietly.");
  assert.equal(disp.hiddenNotes.length, 1, "<!-- --> hidden reasoning block must be intercepted");
  assert.equal(disp.actionChoices.length, 2, "Trailing numbered action choices must be parsed");
  assert.equal(disp.stateBlocks.length, 1);
  assert.match(disp.stateBlocks[0].html, /HP: 95/);
  assert.equal(
    stripHiddenForPreview('<!-- secret -->\n雨落雾港\n<hidden_state>HP 100</hidden_state>'),
    "雨落雾港",
    "Chat preview must strip hidden comments and state blocks"
  );

  // Bulk Lorebook import (FurryBar syntax)
  const bulk = parseBulkLorebookText(
    "李饼的药,陶罐 > 红色药液，用于保持神志清醒。\n鱼形药瓶 > 陈拾送的药瓶。",
    "c1"
  );
  assert.equal(bulk.length, 2);
  assert.deepEqual(bulk[0].keys, ["李饼的药", "陶罐"]);

  // Prompt Assembler: OpenRouter pure lock + 1h caching + English lossless CN + Group Chat
  const card: CharacterCard = {
    id: "c1",
    name: "Elia",
    cardKind: "character",
    tagline: "",
    description: "Silver fox clockmaker of Mistport.",
    personality: "Calm.",
    scenario: "Tower.",
    firstMes: "Welcome.",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "",
    postHistoryInstructions: "",
    responseFormat: "Use <!-- --> and <hidden_state>.",
    freeModeRules: "Free exploration enabled.",
    storylines: [],
    creatorNotes: "",
    tags: ["Furry"],
    creator: "test",
    characterVersion: "1",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: true,
    createdAt: 0,
    updatedAt: 0,
  };
  const worldCard: CharacterCard = {
    ...card,
    id: "w1",
    name: "Mistport World",
    cardKind: "world",
    description: "Steampunk Furry Harbor City.",
    englishLosslessCn: false,
  };
  const persona: Persona = {
    id: "p1",
    name: "Lin",
    description: "Investigator with a brass watch.",
    updatedAt: 0,
  };
  const promptPreset: PromptPreset = {
    id: "pp1",
    name: "Default",
    enforcePersonaAndStateBoundary: true,
    updatedAt: 0,
    blocks: [
      { id: "b1", kind: "system", label: "System", enabled: true, content: "Write vivid prose." },
      { id: "b2", kind: "lorebook_before", label: "LB Before", enabled: true },
      { id: "b3", kind: "character", label: "Char", enabled: true },
      { id: "b4", kind: "persona", label: "Persona", enabled: true },
      { id: "b5", kind: "history", label: "History", enabled: true },
    ],
  };
  const apiPreset: ApiPreset = {
    id: "api1",
    name: "OR Pure",
    protocol: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "sk-test",
    model: "anthropic/claude-sonnet-4",
    temperature: 0.8,
    topP: 0.95,
    maxTokens: 2048,
    openRouterPureLock: true,
    openRouterProviders: ["Amazon Bedrock", "Google Vertex"],
    enablePromptCaching: true,
    cacheTtl: "1h",
    thinkingEffort: "medium",
    allowEnglishThinking: true,
    updatedAt: 0,
  };
  const msgs: ChatMessage[] = [
    {
      id: "m1",
      sessionId: "s1",
      role: "assistant",
      seq: 0,
      activeSwipeIndex: 0,
      createdAt: 0,
      swipes: [{ id: "sw1", content: "Welcome to the clock tower.", createdAt: 0 }],
    },
    {
      id: "m2",
      sessionId: "s1",
      role: "user",
      seq: 1,
      activeSwipeIndex: 0,
      createdAt: 0,
      swipes: [{ id: "sw2", content: "Tell me about the seventh minute.", createdAt: 0 }],
    },
  ];
  const assembled = assemblePrompt({
    sessionId: "sess_sticky_001",
    card,
    groupContext: { speakerCard: card, memberCards: [card], worldCards: [worldCard] },
    persona,
    promptPreset,
    apiPreset,
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
  });

  const payload = assembled.providerPayloadPreview as Record<string, unknown>;
  assert.deepEqual(payload.provider, {
    only: ["Amazon Bedrock", "Google"],
    allow_fallbacks: false,
  });
  assert.equal("top_p" in payload, false, "Claude 4.x must omit top_p when temperature is specified");

  // Claude 5.x must omit both temperature and top_p
  const claude5Assembled = assemblePrompt({
    sessionId: "sess_c5",
    card,
    persona,
    promptPreset,
    apiPreset: { ...apiPreset, model: "anthropic/claude-opus-5.5" },
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
  });
  const c5Payload = claude5Assembled.providerPayloadPreview as Record<string, unknown>;
  assert.equal("temperature" in c5Payload, false, "Claude 5.5 must omit temperature");
  assert.equal("top_p" in c5Payload, false, "Claude 5.5 must omit top_p");

  // DeepSeek must NOT inherit Claude's Bedrock/Google pure provider lock
  const dsAssembled = assemblePrompt({
    sessionId: "sess_ds",
    card,
    persona,
    promptPreset,
    apiPreset: { ...apiPreset, model: "deepseek/deepseek-v4-pro-0813" },
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
  });
  const dsPayload = dsAssembled.providerPayloadPreview as Record<string, unknown>;
  assert.equal("provider" in dsPayload, false, "Non-Claude models must not inherit Claude enterprise provider.only lock");

  // OpenAI GPT-6.2 / o4-mini must use max_completion_tokens
  const gpt6Assembled = assemblePrompt({
    sessionId: "sess_gpt6",
    card,
    persona,
    promptPreset,
    apiPreset: { ...apiPreset, protocol: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-6.2-astra" },
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    enableTrailingActionChoices: true,
    trailingActionChoicesCount: 5,
  });
  const gpt6Payload = gpt6Assembled.providerPayloadPreview as Record<string, unknown>;
  assert.equal(gpt6Payload.max_completion_tokens, apiPreset.maxTokens, "GPT-6.2 must use max_completion_tokens");
  assert.equal("max_tokens" in gpt6Payload, false, "GPT-6.2 must omit legacy max_tokens");
  const gpt6SysText = gpt6Assembled.messages.map((m) => m.content).join("\n");
  assert.match(gpt6SysText, /\*\*选项 5\*\*/, "Trailing action choices directive must include all 5 differentiated options");

  // Blank-line separated **选项 1** .. **选项 5** must all parse cleanly into clickable actionChoices
  const parsedFiveChoices = transformMessageForDisplay(
    "月光洒在屋檐上，白狼微微侧过耳尖。\n\n**选项 1**：顺着他的话接下去，稳住眼前局面\n\n**选项 2**：先环顾四周，确认有没有暗哨\n\n**选项 3**：故意把茶盏推倒制造声响试探他\n\n**选项 4**：直接转身翻窗离开，彻底改写走向\n\n**选项 5**：靠近半步，轻轻碰了碰他发烫的耳尖",
    []
  );
  assert.equal(parsedFiveChoices.actionChoices.length, 5, "Must extract all 5 blank-line separated **选项 N** items");
  assert.deepEqual(
    getTrailingActionChoiceSlots(2).map((s) => s.tag),
    ["常规选项", "意外选项"],
    "2 choices must be Normal + Surprise"
  );
  for (const cnt of [3, 4, 5, 6]) {
    const slots = getTrailingActionChoiceSlots(cnt, "direct");
    assert.equal(slots.length, cnt);
    assert.equal(slots[slots.length - 1].tag, "亲密破冰", `Count ${cnt} (direct) must pin final option to 亲密破冰`);
    const slotsUnf = getTrailingActionChoiceSlots(cnt, "unfiltered");
    assert.equal(slotsUnf[slotsUnf.length - 1].tag, "高热直推", `Count ${cnt} (unfiltered) must pin final option to 高热直推`);
  }
  assert.equal(formatFilterTagWithZh("gore"), "gore (血腥/肢解)");
  assert.equal(formatFilterTagWithZh("non-con"), "non-con (非自愿/强迫)");
  assert.equal(formatFilterTagWithZh("血腥"), "血腥");
  const unfDir = buildContentRatingDirective("18+_intense", "unfiltered");
  assert.match(unfDir, /NO FADE-TO-BLACK/);
  assert.equal(/safety boundaries/i.test(unfDir), false, "18+ directive must not prime model refusal with safety-boundary wording");

  // Google Gemini native protocol must build systemInstruction + BLOCK_NONE safetySettings & parse SSE thought/text/usage
  const geminiAssembled = assemblePrompt({
    sessionId: "sess_gemini",
    card,
    persona,
    promptPreset,
    apiPreset: {
      ...apiPreset,
      protocol: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.5-pro",
      thinkingEffort: "medium",
    },
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
  });
  const gemPayload = geminiAssembled.providerPayloadPreview as Record<string, unknown>;
  assert.ok(gemPayload.systemInstruction, "Gemini native must emit systemInstruction");
  assert.ok(Array.isArray(gemPayload.contents) && (gemPayload.contents as unknown[]).length > 0, "Gemini native must emit contents");
  const gemSafety = gemPayload.safetySettings as Array<{ threshold: string }>;
  assert.equal(gemSafety?.length, 5, "Gemini native must unlock all 5 safety categories");
  assert.ok(gemSafety.every((s) => s.threshold === "BLOCK_NONE"), "Gemini native must set BLOCK_NONE");

  let gemText = "";
  let gemThink = "";
  const gemParser = createSseStreamParser({
    protocol: "gemini",
    model: "gemini-2.5-pro",
    callbacks: {
      onDelta: (d) => { gemText += d; },
      onThinkingDelta: (t) => { gemThink += t; },
    },
  });
  gemParser.feed(
    'data: {"candidates":[{"content":{"role":"model","parts":[{"thought":true,"text":"plan scene"},{"text":"夜风拂过"}]}}],"usageMetadata":{"promptTokenCount":1200,"cachedContentTokenCount":800,"candidatesTokenCount":45}}\n\n'
  );
  const gemResult = gemParser.finish();
  assert.equal(gemThink, "plan scene", "Gemini SSE parser must extract thought parts");
  assert.equal(gemText, "夜风拂过", "Gemini SSE parser must extract text parts");
  assert.equal(gemResult.usage?.promptTokens, 1200, "Gemini SSE parser must extract promptTokenCount");
  assert.equal(gemResult.usage?.cachedTokens, 800, "Gemini SSE parser must extract cachedContentTokenCount");
  assert.equal(gemResult.usage?.completionTokens, 45, "Gemini SSE parser must extract candidatesTokenCount");

  assert.deepEqual(payload.usage, { include: true }, "OpenRouter must inject usage.include=true");
  assert.equal(payload.session_id, "sess_sticky_001", "OpenRouter must inject sticky session_id");
  assert.equal(
    "cache_control" in payload,
    false,
    "OpenRouter must not duplicate top-level cache_control when message-level cache breakpoints exist"
  );
  const cacheBreakpoints = assembled.messages.filter((m) => m.cacheBreakpoint);
  assert.equal(cacheBreakpoints.length, 2, "Must have static + history cache breakpoints");
  const fullText = assembled.messages.map((m) => m.content).join("\n");
  assert.match(fullText, /LOSSLESS SIMPLIFIED CHINESE MODE/);
  assert.match(fullText, /Player Persona Isolation/);
  assert.match(fullText, /MULTI-CHARACTER & WORLD GROUP SCENE/);
  assert.match(fullText, /Steampunk Furry Harbor City/);

  // Prefix stability check: switching active speaker in Group Chat MUST NOT change static prefix
  const assembledSpeaker2 = assemblePrompt({
    sessionId: "sess_sticky_001",
    card,
    groupContext: { speakerCard: worldCard, memberCards: [card], worldCards: [worldCard] },
    persona,
    promptPreset,
    apiPreset,
    messages: msgs,
    lorebooks: entries,
    regexScripts: scripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
  });
  const staticIdx1 = assembled.messages.findIndex((m) => m.cacheBreakpoint === "static");
  const staticIdx2 = assembledSpeaker2.messages.findIndex((m) => m.cacheBreakpoint === "static");
  assert.equal(staticIdx1, staticIdx2, "Static cache breakpoint index must stay identical across speaker switches");
  for (let i = 0; i <= staticIdx1; i++) {
    assert.equal(
      assembled.messages[i].content,
      assembledSpeaker2.messages[i].content,
      `Static prefix message #${i} must remain byte-identical`
    );
  }

  // Proxy injection & volatile prefix sanitization check
  const proxyPrep = prepareForwardedProxyBody(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      model: "anthropic/claude-opus-4.6",
      stream: true,
      messages: [
        { role: "system", content: "Base rules {{time}} {{random::fixed::drift}}" },
        { role: "user", content: "Hello" },
      ],
    },
    { sessionId: "sess_xyz", enablePromptCaching: true, cacheTtl: "1h" }
  );
  assert.deepEqual(proxyPrep.body.usage, { include: true });
  assert.equal(proxyPrep.body.session_id, "sess_xyz");
  assert.deepEqual(proxyPrep.body.cache_control, { type: "ephemeral", ttl: "1h" });
  assert.equal(
    (proxyPrep.body.messages as Array<{ content: string }>)[0].content,
    "Base rules  fixed",
    "Proxy prefix guard must strip volatile timestamps & freeze random macros in leading system block"
  );

  // SSE stream parser test: split chunks + trailing usage-only chunk (choices: []) without dropping last char
  let streamedDelta = "";
  const sseParser = createSseStreamParser({
    protocol: "openrouter",
    model: "anthropic/claude-opus-4.6",
    priceTable: DEFAULT_MODEL_PRICE_TABLE,
    callbacks: {
      onDelta: (d) => {
        streamedDelta += d;
      },
      onThinkingDelta: () => {},
    },
  });
  sseParser.feed(
    'data: {"id":"gen-1733001","provider":"Google Vertex","choices":[{"delta":{"content":"雨落"}}]}\n\n'
  );
  // Deliberately split JSON line mid-chunk & omit trailing newline before finish()
  sseParser.feed('data: {"id":"gen-1733001","choices":[{"delta":{"con');
  sseParser.feed('tent":"雾港！"}}]}\n\n');
  sseParser.feed(
    'data: {"id":"gen-1733001","provider":"Google Vertex","choices":[],"usage":{"prompt_tokens":18400,"completion_tokens":820,"cost":0.009239,"prompt_tokens_details":{"cached_tokens":17100,"cache_write_tokens":0}}}'
  );
  const sseResult = sseParser.finish();
  assert.equal(sseResult.content, "雨落雾港！", "SSE parser must not drop last character");
  assert.equal(streamedDelta, "雨落雾港！");
  assert.equal(sseResult.generationId, "gen-1733001");
  assert.equal(sseResult.usage?.providerName, "Google Vertex");
  assert.equal(sseResult.usage?.promptTokens, 18400);
  assert.equal(sseResult.usage?.cachedTokens, 17100);
  assert.equal(sseResult.usage?.completionTokens, 820);
  assert.equal(sseResult.usage?.costUsd, 0.009239);
  assert.equal(sseResult.usage?.isEstimatedCost, false);
  assert.equal(sseResult.usage?.estimatedSavedPct, 84);
  assert.equal(
    formatMoney(sseResult.usage?.costUsd, "EUR", DEFAULT_CURRENCY_RATES, {
      estimated: sseResult.usage?.isEstimatedCost,
    }),
    "€0.0085"
  );

  // Non-OpenRouter fallback estimation check (must mark isEstimatedCost=true and format with ~)
  const estParser = createSseStreamParser({
    protocol: "openai",
    model: "deepseek-chat",
    priceTable: DEFAULT_MODEL_PRICE_TABLE,
    callbacks: { onDelta: () => {}, onThinkingDelta: () => {} },
  });
  estParser.feed(
    'data: {"id":"chatcmpl-1","choices":[{"delta":{"content":"你好"}}]}\n' +
      'data: {"id":"chatcmpl-1","choices":[],"usage":{"prompt_tokens":10000,"completion_tokens":500,"prompt_tokens_details":{"cached_tokens":8000}}}\n' +
      "data: [DONE]\n"
  );
  const estRes = estParser.finish();
  assert.equal(estRes.content, "你好");
  assert.equal(estRes.usage?.isEstimatedCost, true);
  assert.ok((estRes.usage?.costUsd || 0) > 0, "Estimated cost must be computed from local price table");
  assert.match(
    formatMoney(estRes.usage?.costUsd, "EUR", DEFAULT_CURRENCY_RATES, {
      estimated: estRes.usage?.isEstimatedCost,
    }),
    /^~€/
  );

  // Provider billing & top-up URL auto-mapping + custom relay hiding check
  const makePreset = (patch: Partial<ApiPreset>): ApiPreset => ({ ...apiPreset, ...patch });
  assert.equal(
    resolveProviderBillingInfo(makePreset({ baseUrl: "https://openrouter.ai/api/v1" }))?.url,
    "https://openrouter.ai/settings/credits"
  );
  assert.equal(
    resolveProviderBillingInfo(makePreset({ protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1" }))?.url,
    "https://console.anthropic.com/settings/billing"
  );
  assert.equal(
    resolveProviderBillingInfo(makePreset({ protocol: "openai", baseUrl: "https://api.deepseek.com/v1" }))?.url,
    "https://platform.deepseek.com/top_up"
  );
  assert.equal(
    resolveProviderBillingInfo(makePreset({ protocol: "openai", baseUrl: "https://api.openai.com/v1" }))?.url,
    "https://platform.openai.com/settings/organization/billing/overview"
  );
  assert.equal(
    resolveProviderBillingInfo(
      makePreset({ protocol: "openai", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" })
    )?.url,
    "https://aistudio.google.com/app/plan_information"
  );
  assert.equal(
    resolveProviderBillingInfo(makePreset({ protocol: "openai", baseUrl: "https://my-relay.example.com/v1", billingUrl: "" })),
    null,
    "Unknown custom relay without billingUrl must return null so top-up button hides"
  );
  assert.equal(
    resolveProviderBillingInfo(
      makePreset({
        protocol: "openai",
        baseUrl: "https://my-relay.example.com/v1",
        billingUrl: "https://my-relay.example.com/topup",
      })
    )?.url,
    "https://my-relay.example.com/topup"
  );

  // Chinese Furry Tokenizer + Anti-Fake-Furry (Anti-套皮) Auditor + Chinese Tag Dict tests
  const tokRes = tokenizeChineseFurryQuery("高冷白狼佣兵 不要猫耳");
  assert.match(tokRes.englishQuery, /white wolf/);
  assert.match(tokRes.englishQuery, /mercenary/);
  assert.match(tokRes.englishQuery, /stoic/);
  assert.ok(tokRes.excludeTerms.includes("catgirl"), "Negative exclusion must capture catgirl");
  assert.equal(translateTagToZh("Anthro", true), "兽人");
  assert.equal(translateTagToZh("Furry", true), "福瑞");

  const fakeMagicalGirl = runHeuristicFurryAudit({
    source: "chub",
    remoteId: "fake1",
    name: "Talulla || Burnt-out Magical Girl",
    author: "x",
    tagline: "A sparkly Magical Girl mascot with bunny ears",
    description: "Human anime girl with bunny ears",
    firstMesPreview: "",
    tags: ["Anthro", "Magical Girl"],
    tokenCount: 2500,
    hasLorebook: false,
    lorebookCount: 0,
    firstMesLength: 300,
    coverUrl: "",
    downloadFormat: "png",
  });
  assert.equal(fakeMagicalGirl.verdict, "fake_kemonomimi", "Magical Girl kemonomimi must be blocked");

  const fakeHelluva = runHeuristicFurryAudit({
    source: "chub",
    remoteId: "fake2",
    name: "Helluva Boss [Rewrite]",
    author: "x",
    tagline: "Helluva Boss rewrite",
    description: "Imps in hell",
    firstMesPreview: "",
    tags: ["Furry", "Helluva Boss"],
    tokenCount: 1200,
    hasLorebook: false,
    lorebookCount: 0,
    firstMesLength: 300,
    coverUrl: "",
    downloadFormat: "png",
  });
  assert.equal(fakeHelluva.verdict, "non_furry", "Helluva Boss fandom card must be blocked");

  const trueWolf = runHeuristicFurryAudit({
    source: "wyvern",
    remoteId: "ok1",
    name: "Takeo the Renamon",
    author: "x",
    tagline: "Anthro fox warrior covered in fur with sharp claws",
    description: "Full-body anthropomorphic fox with bushy tail and muzzle",
    firstMesPreview: "",
    tags: ["Furry", "Anthro", "Male"],
    tokenCount: 1700,
    hasLorebook: false,
    lorebookCount: 0,
    firstMesLength: 500,
    coverUrl: "",
    downloadFormat: "json",
  });
  assert.equal(trueWolf.verdict, "true_furry");
  assert.ok(trueWolf.score >= 80);

  console.log("   PASS Macros, Lorebook, Regex/<hidden_state>, Caching, Sticky Prefix Guard, Billing SSE, Top-Up & Anti-Fake-Furry verified.");
}

async function testLiveDiscoverApi() {
  console.log(`3) Testing live Furry Discover API at ${API_BASE}/api/discover/search (default empty q, requireFurryOnly=true, requireLorebook=false)...`);
  const health = await fetch(`${API_BASE}/api/health`);
  assert.equal(health.status, 200, "Health endpoint must return 200");

  const searchRes = await fetch(
    `${API_BASE}/api/discover/search?requireLorebook=false&requireFurryOnly=true&sort=popular&limit=20`
  );
  assert.equal(searchRes.status, 200, "Discover search must return 200");
  const data = (await searchRes.json()) as {
    items: Array<{
      source: string;
      remoteId: string;
      name: string;
      tags: string[];
      tokenCount: number;
      firstMesLength: number;
      hasLorebook: boolean;
      coverUrl: string;
      safetyReport?: { nsfwFlag: boolean; passedBlacklist: boolean; passedQualityGate: boolean };
    }>;
    filteredOutCount: number;
    sources: Array<{ source: string; ok: boolean; count: number; error?: string }>;
  };

  console.log("   Sources:", JSON.stringify(data.sources));
  console.log(
    `   Cleaned Furry items: ${data.items.length}, Filtered out (non-furry/low-quality/NSFW): ${data.filteredOutCount}`
  );
  assert.ok(data.items.length >= 5, `Live Furry Discover search must return plentiful Furry cards (>=5), got ${data.items.length}`);

  for (const item of data.items) {
    assert.ok(item.tokenCount >= 400, `Card ${item.name} below 400 tokens: ${item.tokenCount}`);
    assert.ok(item.firstMesLength >= 60, `Card ${item.name} firstMes too short: ${item.firstMesLength}`);
    const lowerTags = (item.tags || []).map((t) => t.toLowerCase());
    assert.equal(
      lowerTags.includes("human") && !lowerTags.includes("furry") && !lowerTags.includes("anthro"),
      false,
      `Pure human card leaked: ${item.name}`
    );
    assert.equal(item.safetyReport?.nsfwFlag, false);
    assert.equal(item.safetyReport?.passedBlacklist, true);
  }

  const pick = data.items[0];
  console.log(`   Downloading top card: [${pick.source}] ${pick.name} (${pick.tokenCount} tokens)...`);
  const dlRes = await fetch(
    `${API_BASE}/api/discover/download/${encodeURIComponent(pick.source)}/${encodeURIComponent(
      pick.remoteId
    )}`
  );
  assert.equal(dlRes.status, 200, "Card binary download must succeed");
  const dlBytes = new Uint8Array(await dlRes.arrayBuffer());
  const parsed = (
    isPngBytes(dlBytes)
      ? extractCharaFromPng(dlBytes).json
      : JSON.parse(new TextDecoder().decode(dlBytes))
  ) as {
    spec?: string;
    name?: string;
    data?: { name?: string; character_book?: { entries?: unknown[] } };
  };
  const cardName = parsed.data?.name || parsed.name || "";
  assert.ok(cardName.length > 0, "Downloaded card must contain a valid character name");
  console.log(
    `   PASS Downloaded ${isPngBytes(dlBytes) ? "PNG" : "JSON"} card "${cardName}" (${dlBytes.byteLength} bytes, ${
      parsed.data?.character_book?.entries?.length || 0
    } lorebook entries).`
  );

  if (pick.coverUrl) {
    const mediaRes = await fetch(`${API_BASE}${pick.coverUrl}`);
    assert.equal(mediaRes.status, 200, "Media proxy must serve cover image");
    console.log(
      `   PASS Media proxy served cover (${mediaRes.headers.get("content-type")}, cache=${mediaRes.headers.get("x-atelier-cache")}).`
    );
  }
}

async function testLiveProxySseAndGenerationRoute() {
  console.log(`4) Testing live /api/proxy SSE streaming (with trailing usage-only chunk) & /api/openrouter/generation/:id...`);

  // Spin up a tiny local mock LLM upstream server to verify /api/proxy SSE streaming end-to-end
  let receivedUpstreamBody: Record<string, unknown> | null = null;
  const mockServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString();
    });
    req.on("end", () => {
      try {
        receivedUpstreamBody = JSON.parse(raw);
      } catch {
        receivedUpstreamBody = null;
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
      });
      res.write('data: {"id":"gen-live-test","provider":"Google Vertex","choices":[{"delta":{"content":"银狐"}}]}\n\n');
      setTimeout(() => {
        res.write('data: {"id":"gen-live-test","choices":[{"delta":{"content":"轻晃尾巴。"}}]}\n\n');
      }, 20);
      setTimeout(() => {
        // Final usage-only chunk with choices: []
        res.write(
          'data: {"id":"gen-live-test","provider":"Google Vertex","choices":[],"usage":{"prompt_tokens":18400,"completion_tokens":820,"cost":0.009239,"prompt_tokens_details":{"cached_tokens":17100}}}\n\n'
        );
        res.write("data: [DONE]\n\n");
        res.end();
      }, 45);
    });
  });

  await new Promise<void>((resolve) => mockServer.listen(0, "127.0.0.1", () => resolve()));
  const addr = mockServer.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  try {
    const proxyRes = await fetch(`${API_BASE}/api/proxy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetUrl: `http://127.0.0.1:${port}/chat/completions`,
        headers: { Authorization: "Bearer sk-mock" },
        body: {
          model: "anthropic/claude-opus-4.6",
          stream: true,
          usage: { include: true },
          session_id: "sess_live_proxy",
          cache_control: { type: "ephemeral", ttl: "1h" },
          messages: [{ role: "user", content: "Hi" }],
        },
        meta: {
          sessionId: "sess_live_proxy",
          enablePromptCaching: true,
          cacheTtl: "1h",
        },
      }),
    });
    assert.equal(proxyRes.status, 200, "/api/proxy must return 200");
    assert.ok(proxyRes.body, "/api/proxy must return readable stream");

    const parser = createSseStreamParser({
      protocol: "openrouter",
      model: "anthropic/claude-opus-4.6",
      priceTable: DEFAULT_MODEL_PRICE_TABLE,
      callbacks: { onDelta: () => {}, onThinkingDelta: () => {} },
    });
    const reader = proxyRes.body.getReader();
    const decoder = new TextDecoder("utf-8");
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        const tail = decoder.decode();
        if (tail) parser.feed(tail);
        break;
      }
      parser.feed(decoder.decode(value, { stream: true }));
    }
    const res = parser.finish();
    assert.equal(res.content, "银狐轻晃尾巴。", "Live /api/proxy SSE must preserve every character including last punctuation");
    assert.equal(res.usage?.costUsd, 0.009239);
    assert.equal(res.usage?.cachedTokens, 17100);
    assert.equal(res.usage?.providerName, "Google Vertex");
    assert.equal(receivedUpstreamBody?.session_id, "sess_live_proxy");

    // Verify /api/openrouter/generation/:id & /api/openrouter/credits routes are mounted and enforce Authorization header
    const noAuthGen = await fetch(`${API_BASE}/api/openrouter/generation/gen-test-123`);
    assert.equal(noAuthGen.status, 400, "/api/openrouter/generation/:id must reject missing Authorization with 400");
    const noAuthCredits = await fetch(`${API_BASE}/api/openrouter/credits`);
    assert.equal(noAuthCredits.status, 400, "/api/openrouter/credits must reject missing Authorization with 400");

    // Verify /api/ai-helper/translate returns genuine Chinese translation (Google Clients5 primary)
    const trRes = await fetch(`${API_BASE}/api/ai-helper/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ id: "t1", text: "Silver fox clockmaker" }] }),
    });
    assert.equal(trRes.status, 200);
    const trJson = (await trRes.json()) as { translations?: Record<string, string> };
    assert.ok(trJson.translations?.t1 && /[\u4e00-\u9fff]/.test(trJson.translations.t1), `Expected Chinese translation, got ${trJson.translations?.t1}`);
    console.log(`   PASS Live /api/ai-helper/translate: "Silver fox clockmaker" -> "${trJson.translations.t1}"`);

    // Verify Craft Grader (S / A / C) and Asian/Kemono vs Western Cartoon filter
    const epicDragon = {
      source: "chub",
      remoteId: "test/dragon-epic",
      name: "龙江 · 东方赤龙",
      author: "EastArtist",
      tagline: "Ancient Eastern dragon guardian of the imperial river clan, deep RPG chronicle.",
      description: "Muscular bara Eastern dragon anthro warrior in an ancient empire faction war with full quest system.",
      firstMesPreview: "A".repeat(1400),
      tags: ["Furry", "Anthro", "Dragon", "Male", "Fantasy", "RPG", "Lorebook"],
      tokenCount: 6200,
      hasLorebook: true,
      lorebookCount: 8,
      firstMesLength: 1400,
      coverUrl: "",
      downloadFormat: "png" as const,
    };
    const shallowBot = {
      source: "chub",
      remoteId: "test/shallow",
      name: "Ziara | Original",
      author: "SimpleWolf",
      tagline: "A cute tomboy tigress looking for a roommate (Ali:chat + Plists)",
      description: "Just a quick bot for fun.",
      firstMesPreview: "Hey roommate!",
      tags: ["Furry", "Female"],
      tokenCount: 837,
      hasLorebook: false,
      lorebookCount: 0,
      firstMesLength: 80,
      coverUrl: "",
      downloadFormat: "png" as const,
    };
    const senkoFake = {
      ...shallowBot,
      remoteId: "test/senko",
      name: "The Helpful Fox Senko",
      author: "CassandraZX",
      tagline: "Free-form self-contained RPG bot",
      tokenCount: 5610,
    };
    const nalaFake = {
      ...shallowBot,
      remoteId: "test/nala",
      name: "Nala, the Normal",
      author: "Zootopiabest",
      tokenCount: 1983,
    };

    const gEpic = gradeCardCraft(epicDragon);
    const gShallow = gradeCardCraft(shallowBot);
    assert.equal(gEpic.tier, "S", `Expected S tier for 6200-token lorebook dragon, got ${gEpic.tier} (${gEpic.score})`);
    assert.equal(gShallow.tier, "C", `Expected C tier for shallow roommate bot, got ${gShallow.tier} (${gShallow.score})`);
    assert.equal(isWesternCartoonOrKemonomimi(senkoFake), true, "Senko must be blocked in asian_kemono standard");
    assert.equal(isWesternCartoonOrKemonomimi(nalaFake), true, "Zootopiabest / Nala must be blocked in asian_kemono standard");
    assert.equal(isWesternCartoonOrKemonomimi(shallowBot), true, "Cute tomboy tigress must be blocked in asian_kemono standard");
    assert.equal(isWesternCartoonOrKemonomimi(epicDragon), false, "Eastern dragon must pass asian_kemono standard");
    assert.ok(computeAsianKemonoAffinity(epicDragon) > 50, "Eastern dragon should get strong Asian/Kemono affinity bonus");

    // Verify /api/discover/search returns real totalPages >= 1
    const discRes = await fetch(`${API_BASE}/api/discover/search?sort=depth&page=1&limit=24&requireFurryOnly=true`);
    assert.equal(discRes.status, 200);
    const discJson = (await discRes.json()) as { total?: number; totalPages?: number; currentPage?: number };
    assert.ok((discJson.totalPages || 0) >= 1, `Expected totalPages >= 1, got ${discJson.totalPages}`);
    assert.equal(discJson.currentPage, 1);
    console.log(`   PASS Craft Grader (S/C), Asian-Kemono filter, and Pagination (totalPages=${discJson.totalPages}, total≈${discJson.total}) verified.`);
    console.log("   PASS Live /api/proxy SSE + trailing usage chunk, /api/openrouter/generation/:id & /api/openrouter/credits verified.");
  } finally {
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  }
}

async function testLv1SealedCardProtection() {
  console.log("5) Testing Lv.1 Sealed Card Protection (AES-256-GCM + PNG round-trip + tamper guard + preview redaction)...");

  const secretDesc = "LV1_SECRET_CHAR_DESCRIPTION_9012";
  const secretLore = "LV1_SECRET_WORLDBOOK_ENTRY_3456";
  const secretFmt = "<!-- LV1_SECRET_DIRECTOR_FORMAT -->";
  const secretFirstMes = "LV1_SECRET_OPENING_GREETING_7890";

  const authorCard: CharacterCard = {
    id: "card_lv1_author",
    name: "北境雪狼",
    cardKind: "character",
    species: "雪狼兽人",
    gender: "male",
    tagline: "公开预告：风雪中的守望者",
    description: secretDesc,
    personality: "沉稳",
    scenario: "雪夜营帐",
    firstMes: secretFirstMes,
    alternateGreetings: ["LV1_SECRET_ALT_2"],
    mesExample: "LV1_SECRET_EXAMPLE",
    systemPrompt: "LV1_SECRET_SYS_PROMPT",
    postHistoryInstructions: "LV1_SECRET_POST_HIST",
    responseFormat: secretFmt,
    freeModeRules: "LV1_SECRET_FREE_MODE",
    storylines: [],
    creatorNotes: "LV1_SECRET_NOTE",
    tags: ["Furry", "atelier-furry"],
    creator: "TestAuthor",
    characterVersion: "1.0",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: false,
    createdAt: 1,
    updatedAt: 1,
  };

  const authorLore: LorebookEntry[] = [
    {
      id: "lb_lv1_1",
      cardId: authorCard.id,
      title: "LV1_SECRET_LB_TITLE",
      content: secretLore,
      mode: "constant",
      keys: ["LV1_SECRET_KEY"],
      useRegex: false,
      caseSensitive: false,
      scanDepth: 4,
      order: 100,
      position: "before_char",
      depth: 2,
      role: "system",
      sticky: 0,
      cooldown: 0,
      enabled: true,
      updatedAt: 1,
    },
  ];

  const sealedV3 = await buildSealedV3CardJson(authorCard, authorLore, [], {
    level: "sealed",
    keepFirstMesPublic: false,
    antiLeakGuard: true,
    allowPlayerStyleTweak: true,
  });

  // Round-trip through PNG tEXt chunk (just like QQ group PNG export/import!)
  const pngBytes = embedCharaIntoPng(createFallbackPngBytes(), sealedV3, {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: sealedV3.data,
  });
  const extracted = extractCharaFromPng(pngBytes);
  const extractedRaw = JSON.stringify(extracted.json);

  for (const s of [secretDesc, secretLore, secretFmt, secretFirstMes, "LV1_SECRET_LB_TITLE", "LV1_SECRET_SYS_PROMPT"]) {
    assert.equal(extractedRaw.includes(s), false, `Sealed PNG leaked plaintext: ${s}`);
  }
  const sealedMeta = ((extracted.json.data as Record<string, unknown>).extensions as Record<string, unknown>)
    .atelier_sealed_v1 as CharacterCard["protection"];
  assert.ok(sealedMeta && sealedMeta.level === "sealed");

  // Tamper rejection check
  const badPayload = sealedMeta.sealedPayload.slice(0, -4) + "ZZZZ";
  await assert.rejects(() => unsealCardPayload(badPayload, "card_imp"), /解析|校验|损坏/);

  // Simulated imported card (zero plaintext stored in IndexedDB!)
  const importedSealed: CharacterCard = {
    ...authorCard,
    id: "card_imp",
    description: "",
    personality: "",
    scenario: "",
    firstMes: "",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "",
    postHistoryInstructions: "",
    responseFormat: "",
    freeModeRules: "",
    creatorNotes: "",
    protection: sealedMeta,
  };
  assert.equal(isSealedCard(importedSealed), true);

  const bundle = await resolveRuntimeCardBundle(importedSealed, [], []);
  assert.equal(bundle.card.description, secretDesc);
  assert.equal(bundle.card.firstMes, secretFirstMes);
  assert.equal(bundle.lorebooks[0]?.content, secretLore);

  const preset: PromptPreset = {
    id: "p",
    name: "p",
    enforcePersonaAndStateBoundary: true,
    blocks: [
      { id: "1", kind: "lorebook_before", label: "lb", enabled: true },
      { id: "2", kind: "character", label: "c", enabled: true },
      { id: "3", kind: "persona", label: "u", enabled: true },
      { id: "4", kind: "history", label: "h", enabled: true },
    ],
    updatedAt: 1,
  };
  const api: ApiPreset = {
    id: "a",
    name: "a",
    protocol: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    model: "anthropic/claude-sonnet-4.5",
    temperature: 0.8,
    topP: 0.95,
    maxTokens: 4096,
    enablePromptCaching: true,
    cacheTtl: "5m",
    thinkingEffort: "off",
    allowEnglishThinking: true,
    openRouterPureLock: false,
    openRouterProviders: [],
    updatedAt: 1,
  };
  const persona: Persona = { id: "u", name: "旅人", description: "测试旅人", updatedAt: 1 };
  const msgs: ChatMessage[] = [
    {
      id: "m1",
      sessionId: "s1",
      role: "user",
      seq: 0,
      activeSwipeIndex: 0,
      swipes: [{ id: "sw1", content: "测试", createdAt: 1 }],
      createdAt: 1,
    },
  ];

  const real = assemblePrompt({
    card: bundle.card,
    persona,
    promptPreset: preset,
    apiPreset: api,
    messages: msgs,
    lorebooks: bundle.lorebooks,
    regexScripts: bundle.regexScripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    antiLeakGuard: bundle.antiLeakGuard,
  });
  const redacted = assemblePrompt({
    card: bundle.card,
    persona,
    promptPreset: preset,
    apiPreset: api,
    messages: msgs,
    lorebooks: bundle.lorebooks,
    regexScripts: bundle.regexScripts,
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    antiLeakGuard: bundle.antiLeakGuard,
    redactSealedCardIds: new Set([importedSealed.id]),
  });

  const redactedStr = JSON.stringify(redacted);
  assert.equal(redactedStr.includes(secretDesc), false, "Preview leaked description!");
  assert.equal(redactedStr.includes(secretLore), false, "Preview leaked lorebook!");
  assert.equal(redactedStr.includes("LV1_SECRET_LB_TITLE"), false, "Preview leaked lorebook title!");
  assert.equal(redacted.estimatedTokens, real.estimatedTokens, "Preview token budget mismatch!");
  console.log(`   PASS Lv.1 AES-256-GCM PNG round-trip, tamper rejection & zero-leak preview (${redacted.estimatedTokens} tokens) verified.`);
}

async function testAntiDetailLossMemoryEngine() {
  console.log("6) Testing 3-Layer Anti-Detail-Loss Memory Engine (append-only chapters + pinned anchors + cache-safe window)...");

  const msgs: ChatMessage[] = Array.from({ length: 18 }, (_, i) => ({
    id: `mem_m_${i}`,
    sessionId: "sess_mem",
    role: i % 2 === 0 ? "assistant" : "user",
    seq: i,
    activeSwipeIndex: 0,
    createdAt: i + 1,
    swipes: [
      {
        id: `sw_${i}`,
        createdAt: i + 1,
        content:
          i === 1
            ? "我把鱼形青瓷药瓶藏进左袖暗袋，并约定三日后亥时在朱雀桥见面。"
            : `第 ${i + 1} 楼剧情推进内容，细节编号 #${i + 1}。`,
      },
    ],
  }));

  const mem = createDefaultSessionMemory();
  mem.keepRecentCount = 8;
  mem.batchSize = 6;

  // Candidate messages must exclude latest 8 verbatim turns (seqs 10..17)
  const cands = getArchiveCandidateMessages(msgs, mem);
  assert.equal(cands.length, 10, `Expected 10 archive candidates, got ${cands.length}`);
  assert.equal(cands[cands.length - 1].seq, 9, "Must never touch latest keepRecentCount messages");

  // Archive first batch (seqs 0..5)
  const batch1 = cands.slice(0, 6);
  const arch = buildOfflineMemoryArchive(batch1, "李饼", "旅人");
  assert.equal(arch.chapter.fromSeq, 0);
  assert.equal(arch.chapter.toSeq, 5);
  assert.ok(arch.newAnchors.length >= 1, "Offline archiver must extract micro-detail anchor from #2");
  assert.ok(
    arch.newAnchors.some((a) => a.fact.includes("鱼形青瓷药瓶") || a.fact.includes("朱雀桥")),
    "Extracted micro-detail must preserve exact item/promise wording"
  );

  const updatedMem = {
    ...mem,
    archivedUpToSeq: arch.chapter.toSeq,
    chapters: [arch.chapter],
    anchors: arch.newAnchors,
  };

  // Verify sliding window drops seqs 0..5 while keeping seqs 6..17 verbatim
  const win = selectActiveWindowMessages(msgs, updatedMem);
  assert.equal(win.archivedCount, 6);
  assert.equal(win.activeMessages.length, 12);
  assert.equal(win.activeMessages[0].seq, 6);

  // Verify Prompt Assembly places memory inside static prefix BEFORE cache breakpoint
  const mockCard: CharacterCard = {
    id: "c_mem",
    name: "李饼",
    cardKind: "character",
    tagline: "",
    description: "白猫兽人少卿",
    personality: "",
    scenario: "",
    firstMes: "",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "",
    postHistoryInstructions: "",
    responseFormat: "",
    freeModeRules: "",
    storylines: [],
    creatorNotes: "",
    tags: [],
    creator: "test",
    characterVersion: "1.0",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const preset: PromptPreset = {
    id: "p",
    name: "p",
    enforcePersonaAndStateBoundary: true,
    blocks: [
      { id: "1", kind: "character", label: "c", enabled: true },
      { id: "2", kind: "persona", label: "u", enabled: true },
      { id: "3", kind: "history", label: "h", enabled: true },
    ],
    updatedAt: 1,
  };
  const api: ApiPreset = {
    id: "a",
    name: "a",
    protocol: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey: "",
    model: "anthropic/claude-sonnet-4.5",
    temperature: 0.8,
    topP: 0.95,
    maxTokens: 4096,
    enablePromptCaching: true,
    cacheTtl: "5m",
    thinkingEffort: "off",
    allowEnglishThinking: true,
    openRouterPureLock: false,
    openRouterProviders: [],
    updatedAt: 1,
  };
  const persona: Persona = { id: "u", name: "旅人", description: "旅人", updatedAt: 1 };

  const assembled = assemblePrompt({
    card: mockCard,
    persona,
    promptPreset: preset,
    apiPreset: api,
    messages: msgs,
    lorebooks: [],
    regexScripts: [],
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    sessionMemory: updatedMem,
  });

  const chapterMsg = assembled.messages.find((m) => m.sourceLabel?.includes("长期章节归档"));
  assert.ok(chapterMsg, "Stable append-only chapter archive must be injected into assembled prompt");
  assert.equal(
    chapterMsg.cacheBreakpoint,
    "static",
    "Long-term chapter archive must sit inside static prompt-cache prefix"
  );

  const anchorIdx = assembled.messages.findIndex((m) => m.sourceLabel?.includes("细节锚点"));
  const histBpIdx = assembled.messages.findIndex((m) => m.cacheBreakpoint === "history");
  assert.ok(anchorIdx > histBpIdx && histBpIdx >= 0, "Live +ANCHOR vault must sit AFTER history cache breakpoint to prevent 0% cache hit rate");
  assert.ok(
    assembled.messages[anchorIdx].content.includes("PINNED MICRO-DETAILS"),
    "Deferred anchor block must include pinned micro-detail vault"
  );

  // Verify OpenRouter reasoning never sends BOTH effort and max_tokens (HTTP 400 fix)
  const memPayload = assembled.providerPayloadPreview as Record<string, unknown>;
  const memReasoning = memPayload.reasoning as Record<string, unknown> | undefined;
  assert.ok(
    !(memReasoning && "effort" in memReasoning && "max_tokens" in memReasoning),
    "OpenRouter reasoning must NEVER send both effort and max_tokens together"
  );
  const memPayloadMsgs = memPayload.messages as Array<Record<string, unknown>>;
  assert.equal(memPayloadMsgs[0].role, "system", "Leading static system blocks must consolidate into 1 canonical cached system message");
  assert.ok(
    Array.isArray(memPayloadMsgs[0].content) &&
      Boolean((memPayloadMsgs[0].content as Array<Record<string, unknown>>)[0]?.cache_control),
    "Consolidated leading system message must carry cache_control"
  );

  // Verify adding a new +ANCHOR leaves consolidated static system prefix 100% byte-identical
  const withExtraAnchor: SessionMemoryState = {
    ...updatedMem,
    anchors: [
      {
        id: "anc_turn_extra",
        category: "item_clue",
        fact: "新回合新增细节：银怀表停在三点零七分",
        sourceSeq: 17,
        pinned: true,
        createdAt: 2,
      },
      ...updatedMem.anchors,
    ],
  };
  const assembledNextTurn = assemblePrompt({
    sessionId: "s_mem",
    card: mockCard,
    persona,
    promptPreset: preset,
    apiPreset: api,
    messages: msgs,
    lorebooks: [],
    regexScripts: [],
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    sessionMemory: withExtraAnchor,
  });
  const nextPayloadMsgs = (assembledNextTurn.providerPayloadPreview as Record<string, unknown>)
    .messages as Array<Record<string, unknown>>;
  assert.deepEqual(
    memPayloadMsgs[0],
    nextPayloadMsgs[0],
    "Adding a new +ANCHOR must leave static cached system prefix 100% byte-identical"
  );

  // Disabling memory must losslessly restore all 18 raw messages
  const restored = selectActiveWindowMessages(msgs, { ...updatedMem, enabled: false });
  assert.equal(restored.archivedCount, 0);
  assert.equal(restored.activeMessages.length, 18);

  // Verify Golden Director 3-mode logic + 0-Token reply delta capture
  const bespokeCard: CharacterCard = {
    ...mockCard,
    responseFormat: "<!-- 🎞 Shots / 🐾 Body Check / 🔒 Knowledge Check -->",
  };
  assert.equal(cardHasCustomHiddenDirector(bespokeCard), true);
  assert.equal(cardHasCustomHiddenDirector(mockCard), false);
  assert.equal(buildHiddenBlockDirectorDirective("raw", true), null);
  assert.ok(
    buildHiddenBlockDirectorDirective("smart", true)?.content.includes("NON-INVASIVE")
  );
  assert.ok(
    buildHiddenBlockDirectorDirective("slim", true)?.content.includes("DO NOT output \"📚 Lorebook Index\"")
  );

  const sampleReply = `<!--
📍 进度：[第30回合 | 伏虎山大帐]
📝 本步短记：[Step 30] 血蝉闯帐问罪，李饼认出她是楼船刺客
+ANCHOR[习性]: 血蝉为黄喉貂兽人，左腿为木制假腿、锁骨有深疤
+ANCHOR[承诺]: 约定明晚子时在大理寺档案库碰头
-ANCHOR: 鱼形青瓷药瓶
-->
正文内容`;
  const deltas = extractMemoryDeltasFromReply(sampleReply, 29);
  assert.ok(deltas.shortTermBeat?.includes("血蝉闯帐问罪"));
  assert.equal(deltas.newAnchors.length, 2);
  assert.equal(deltas.newAnchors[0].category, "trait_bond");
  assert.equal(deltas.newAnchors[1].category, "promise_hook");
  assert.deepEqual(deltas.resolveKeywords, ["鱼形青瓷药瓶"]);

  let idSeq = 0;
  const merged = mergeReplyMemoryDeltas(updatedMem, deltas, 29, () => `anc_auto_${++idSeq}`);
  assert.equal(merged.addedStepBeat, true);
  assert.equal(merged.addedAnchorCount, 2);
  assert.ok(merged.resolvedCount >= 1, "Expected -ANCHOR to mark matching old anchor resolved");

  console.log("   PASS 3-Layer Anti-Detail-Loss Memory Engine + Golden Director 3-Modes + 0-Token Delta Capture verified.");
}

async function testPreviewEditTargetsAndToolBilling() {
  console.log("7) Testing Context Preview editTarget mapping & AI Polish/Persona/Tool billing aggregation...");

  // 1) Multi-pass AI usage merge (e.g., 2-pass AI card polish or multi-turn AI persona builder)
  const u1 = normalizeTokenUsage(
    {
      promptTokens: 2400,
      cachedTokens: 0,
      cacheWriteTokens: 0,
      completionTokens: 1600,
      costUsd: 0.0312,
      isEstimatedCost: false,
      model: "anthropic/claude-sonnet-5.5",
      providerName: "Google Vertex",
    },
    { model: "anthropic/claude-sonnet-5.5" }
  );
  const u2 = normalizeTokenUsage(
    {
      promptTokens: 3100,
      cachedTokens: 2000,
      cacheWriteTokens: 0,
      completionTokens: 1800,
      costUsd: 0.0248,
      isEstimatedCost: false,
      model: "anthropic/claude-sonnet-5.5",
      providerName: "Google Vertex",
    },
    { model: "anthropic/claude-sonnet-5.5" }
  );
  const merged = mergeTokenUsages([u1, u2]);
  assert.ok(merged, "Merged TokenUsage must be defined");
  assert.equal(merged.promptTokens, 5500);
  assert.equal(merged.cachedTokens, 2000);
  assert.equal(merged.completionTokens, 3400);
  assert.ok(Math.abs((merged.costUsd || 0) - 0.056) < 1e-6);
  assert.equal(merged.isEstimatedCost, false);

  const briefCny = formatUsageBriefText(merged, "CNY", DEFAULT_CURRENCY_RATES);
  assert.ok(briefCny.includes("5,500") && briefCny.includes("3,400") && briefCny.includes("¥"));

  // 2) Fallback estimation when upstream relay omits SSE usage chunk
  const fallbackPreset: ApiPreset = {
    id: "p_fb",
    name: "Test",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    apiKey: "test",
    model: "deepseek-chat",
    temperature: 0.7,
    topP: 0.9,
    maxTokens: 4096,
    openRouterPureLock: false,
    openRouterProviders: [],
    enablePromptCaching: false,
    cacheTtl: "5m",
    thinkingEffort: "off",
    allowEnglishThinking: false,
    updatedAt: 1,
  };
  const resolvedFallback = await resolveToolUsageWithReconcile(
    fallbackPreset,
    {
      content: "这是一段由 AI 生成或局部改写后的银灰狼兽人角色设定文本。",
      thinking: "",
      usage: undefined,
    },
    DEFAULT_MODEL_PRICE_TABLE,
    "原始角色设定提示词输入内容"
  );
  assert.ok(resolvedFallback, "Fallback tool usage must be estimated when SSE usage is absent");
  assert.ok(resolvedFallback.promptTokens > 0);
  assert.ok(resolvedFallback.completionTokens > 0);
  assert.equal(resolvedFallback.isEstimatedCost, true);
  assert.ok((resolvedFallback.costUsd || 0) > 0);

  // 3) Verify assemblePrompt attaches accurate editTarget metadata to every editable preview block
  const card: CharacterCard = {
    id: "card_prev_edit",
    name: "苍岚",
    cardKind: "character",
    species: "苍狼兽人",
    tagline: "北境巡林官",
    description: "银灰毛色苍狼兽人",
    personality: "外冷内热",
    scenario: "风雪哨塔",
    firstMes: "开场白",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "卡片系统指令",
    postHistoryInstructions: "尾部防遗忘后置指令",
    responseFormat: "四段式回复格式",
    freeModeRules: "自由模式规则",
    storylines: [],
    creatorNotes: "",
    tags: [],
    creator: "test",
    characterVersion: "1.0",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: false,
    createdAt: 1,
    updatedAt: 1,
  };
  const persona: Persona = {
    id: "persona_prev_1",
    name: "阿泽",
    species: "雪豹兽人",
    description: "年轻行商药师",
    updatedAt: 1,
  };
  const promptPreset: PromptPreset = {
    id: "pp_prev",
    name: "默认",
    enforcePersonaAndStateBoundary: true,
    blocks: [
      { id: "blk_sys", kind: "system", label: "主系统指令", enabled: true, content: "系统指令正文" },
      { id: "blk_lb_b", kind: "lorebook_before", label: "角色前世界书", enabled: true },
      { id: "blk_char", kind: "character", label: "角色设定", enabled: true },
      { id: "blk_pers", kind: "persona", label: "玩家自设", enabled: true },
      { id: "blk_hist", kind: "history", label: "对话历史", enabled: true },
      { id: "blk_an", kind: "authors_note", label: "作者笔记", enabled: true, depth: 1, role: "system", content: "作者笔记正文" },
    ],
    updatedAt: 1,
  };
  const lbs: LorebookEntry[] = [
    {
      id: "lb_prev_const",
      cardId: card.id,
      title: "条目1 · 北境地理",
      content: "北境常年风雪。",
      mode: "constant",
      keys: ["北境"],
      useRegex: false,
      caseSensitive: false,
      scanDepth: 4,
      order: 100,
      position: "before_char",
      depth: 2,
      role: "system",
      sticky: 0,
      cooldown: 0,
      enabled: true,
      updatedAt: 1,
    },
  ];
  const msgs: ChatMessage[] = [
    {
      id: "msg_prev_1",
      sessionId: "s_prev",
      role: "user",
      seq: 0,
      activeSwipeIndex: 0,
      swipes: [{ id: "sw_prev_1", content: "你好，苍岚！", createdAt: 1 }],
      createdAt: 1,
    },
  ];
  const mem = createDefaultSessionMemory();
  mem.archivedUpToSeq = -1;
  mem.chapters = [
    {
      id: "ch_prev_1",
      fromSeq: 0,
      toSeq: 1,
      title: "初遇哨塔",
      summary: "阿泽在风雪夜抵达哨塔。",
      createdAt: 1,
    },
  ];
  mem.anchors = [
    {
      id: "anc_prev_1",
      category: "item_clue",
      fact: "左袖藏着青瓷药瓶",
      pinned: true,
      createdAt: 1,
    },
  ];

  const preview = assemblePrompt({
    card,
    persona,
    promptPreset,
    apiPreset: fallbackPreset,
    messages: msgs,
    lorebooks: lbs,
    regexScripts: [],
    variables: {},
    lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
    allowEnglishThinkingGlobal: true,
    sessionMemory: mem,
  });

  const targetKinds = new Set(
    preview.messages.map((m) => m.editTarget?.kind).filter(Boolean)
  );
  for (const expectedKind of [
    "prompt_block",
    "lorebook",
    "card_profile",
    "persona",
    "history_message",
    "memory_chapters",
    "memory_anchors",
    "card_field",
  ] as const) {
    assert.equal(
      targetKinds.has(expectedKind),
      true,
      `Expected assemblePrompt to populate editTarget kind "${expectedKind}"`
    );
  }

  console.log("   PASS Context Preview editTarget mapping & AI tool billing aggregation verified.");
}

async function main() {
  await testPngAndCharxCodecs();
  await testEnginePipeline();
  await testLv1SealedCardProtection();
  await testAntiDetailLossMemoryEngine();
  await testPreviewEditTargetsAndToolBilling();
  await testLiveDiscoverApi();
  await testLiveProxySseAndGenerationRoute();
  console.log("\nALL STAGE-4 BACKEND & ENGINE SELF-TESTS PASSED!");
}

main().catch((err) => {
  console.error("SELF-TEST FAILED:", err);
  process.exit(1);
});
