import { db, makeId } from "../db/database";
import { mergeTokenUsages } from "../engine/billing";
import { buildAdvancePrompt, buildDraftPrompt, buildPickChoicePrompt, cleanDraft } from "../engine/autopilot";
import { streamChatCompletion, streamChatCompletionWithTools } from "../engine/llm-client";
import { stripHiddenForPreview } from "../engine/regex-pipeline";
import { REGEX_PLACEMENT } from "../engine/st-regex";
import { executeToolCall, getEnabledToolDefinitions } from "../engine/tool-registry";
import type { AssembleInput } from "../engine/prompt-assembler";
import type {
  ApiPreset,
  AssembledPromptPreview,
  ChatMessage,
  ChatSession,
  MessageSwipe,
  TokenUsage,
} from "../types/models";
import { getLanguage, tr } from "../ui/language";
import { archiveWhenDue, captureMemory, settleCosts } from "./after-reply";
import { noteAnswer } from "./connection";
import { loadMessages, patchSession, saveApiPreset } from "./data";
import { isWide } from "./navigation";
import { routeModel } from "./routing";
import { applyStoredRegex, assembleFor, resolveRuntime, type SessionRuntime } from "./runtime";
import {
  activeText,
  isToolCallingOn,
  isWebSearchOn,
  selectApiPreset,
  selectCardMap,
  selectPersona,
  selectSession,
  selectSettings,
} from "./selectors";
import { errorText, getState, notify, setState, type Stream } from "./store";

export interface GenerationOutcome {
  sessionId: string;
  ok: boolean;
  /** Why there is no reply */
  reason?: "error" | "empty" | "aborted";
  text: string;
  costUsd: number;
}

let controller: AbortController | null = null;
/** Asks once more for what failed last. */
let askAgain: (() => Promise<unknown>) | null = null;
const listeners = new Set<(outcome: GenerationOutcome) => void>();

export const isBusy = (): boolean => controller !== null;
export const stopGeneration = (): void => controller?.abort();

/** Tells how every reply ended. */
export function onReply(listener: (outcome: GenerationOutcome) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Tries again what failed: a new reply, another version, the end of one, or a draft. */
export const retryLast = async (): Promise<void> => void (await (askAgain ?? requestReply)());

export interface SentRequest {
  model: string;
  sentAt: number;
  prompt: AssembledPromptPreview;
}

const KEPT_REQUESTS = 12;
/** What was sent for the last replies since the app opened, by version. Protected texts are blacked out. */
const sentRequests = new Map<string, SentRequest>();
export const sentRequest = (swipeId: string): SentRequest | undefined => sentRequests.get(swipeId);

/** Where a reply goes: a new message, another version of one, or the end of one. */
type Target = { kind: "new" } | { kind: "version" | "extend"; messageId: string };

interface ReplyOptions {
  target?: Target;
  speakerId?: string;
  preset?: ApiPreset;
  /** A line of the app that ends the prompt. It is never stored. */
  instruction?: string;
}

function instructionMessage(sessionId: string, content: string, seq: number): ChatMessage {
  const createdAt = Date.now();
  return {
    id: makeId("tmp"),
    sessionId,
    role: "user",
    seq,
    activeSwipeIndex: 0,
    createdAt,
    swipes: [{ id: makeId("sw"), content, createdAt }],
  };
}

/** Collects a stream and shows it at most once per frame. */
function openStream(
  kind: Stream["kind"],
  sessionId: string,
  speakerName: string,
  target: Pick<Stream, "messageId" | "extends"> = {}
) {
  let shown: Stream = { kind, sessionId, speakerName, ...target, startedAt: Date.now(), text: "", thinking: "", tools: [] };
  let frame = 0;
  const show = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      setState({ stream: shown });
    });
  };
  let usage: TokenUsage | undefined;
  setState({ stream: shown, generationError: null });
  return {
    get: () => shown,
    usage: () => usage,
    callbacks: {
      onDelta: (d: string) => {
        shown = { ...shown, text: shown.text + d };
        show();
      },
      onThinkingDelta: (d: string) => {
        shown = { ...shown, thinking: shown.thinking + d };
        show();
      },
      onUsage: (u: TokenUsage) => void (usage = u),
    },
    onTool: (activity: Stream["tools"][number]) => {
      shown = { ...shown, tools: [...shown.tools, activity] };
      show();
    },
    /** With what takes its place, so that both are never on screen. */
    close: (messages?: ChatMessage[]) => {
      cancelAnimationFrame(frame);
      setState(messages ? { messages, stream: null } : { stream: null });
    },
  };
}

async function callModel(
  session: ChatSession,
  preset: ApiPreset,
  prompt: AssembledPromptPreview,
  runtime: SessionRuntime,
  stream: ReturnType<typeof openStream>,
  signal: AbortSignal
) {
  const set = selectSettings(getState());
  const options = { sessionId: session.id, priceTable: set.modelPriceTable };
  if (!isToolCallingOn(session, preset, set)) {
    return streamChatCompletion(preset, prompt.messages, stream.callbacks, signal, options);
  }
  return streamChatCompletionWithTools(preset, prompt.messages, stream.callbacks, signal, {
    ...options,
    clientTools: getEnabledToolDefinitions(),
    maxRounds: 3,
    onToolActivity: stream.onTool,
    executeTool: async (call) => {
      const { text, summaryZh, ok } = await executeToolCall(call, {
        loreEntries: runtime.lorebooks.map(({ title, keys, content }) => ({ title, keys, content })),
        memoryAnchors: (session.memory?.anchors ?? []).map(({ fact, category, resolved }) => ({
          fact, category, resolved,
        })),
        signal,
      });
      return { text, summaryZh, ok };
    },
  });
}

const isAbort = (err: unknown): boolean => (err as { name?: string } | null)?.name === "AbortError";

function fail(kind: Stream["kind"], message: string, model: string): void {
  setState({ generationError: { kind, message, model, time: new Date().toLocaleTimeString(getLanguage()) } });
  // The room shows it where the reply would be.
  const { section, detail } = getState();
  if (section !== "chat" || !(detail.chat || isWide())) notify(message);
}

/** Writes a reply where it belongs and returns the message. */
async function storeReply(
  session: ChatSession,
  runtime: SessionRuntime,
  target: Target,
  history: readonly ChatMessage[],
  swipe: MessageSwipe,
  closeStream: (messages: ChatMessage[]) => void
): Promise<ChatMessage> {
  const existing = target.kind === "new" ? undefined : await db.messages.get(target.messageId);
  let message: ChatMessage;
  if (existing && target.kind === "extend") {
    message = {
      ...existing,
      swipes: existing.swipes.map((s, i) => {
        if (i !== existing.activeSwipeIndex) return s;
        const gap = s.content.endsWith("\n") || swipe.content.startsWith("\n") ? "" : "\n\n";
        const tools = [...(s.toolActivities ?? []), ...(swipe.toolActivities ?? [])];
        return {
          ...s,
          content: s.content + gap + swipe.content.trimStart(),
          thinking: [s.thinking, swipe.thinking].filter(Boolean).join("\n\n---\n\n") || undefined,
          usage: mergeTokenUsages([s.usage, swipe.usage]),
          toolActivities: tools.length ? tools : undefined,
          webCitations: swipe.webCitations ?? s.webCitations,
        };
      }),
    };
  } else if (existing) {
    message = {
      ...existing,
      swipes: [...existing.swipes, swipe],
      activeSwipeIndex: existing.swipes.length,
    };
  } else {
    message = {
      id: makeId("msg"),
      sessionId: session.id,
      role: "assistant",
      speakerCardId: runtime.speaker.id,
      speakerName: runtime.speaker.name,
      seq: Math.max(-1, ...history.map((m) => m.seq)) + 1,
      activeSwipeIndex: 0,
      createdAt: swipe.createdAt,
      swipes: [swipe],
    };
  }
  await db.messages.put(message);
  const messages = await loadMessages(session.id);
  if (getState().activeSessionId === session.id) closeStream(messages);
  return message;
}

async function reply(session: ChatSession, history: ChatMessage[], options: ReplyOptions = {}): Promise<void> {
  if (isBusy()) return;
  const own = (controller = new AbortController());
  const outcome = await generate(session, history, options, own.signal);
  controller = null;
  listeners.forEach((listener) => listener({ sessionId: session.id, ...outcome }));
}

async function generate(
  session: ChatSession,
  history: ChatMessage[],
  { target = { kind: "new" }, speakerId, preset: asked, instruction }: ReplyOptions,
  signal: AbortSignal
): Promise<Omit<GenerationOutcome, "sessionId">> {
  const now = getState();
  const base = asked ?? selectApiPreset(now);
  const failed = { ok: false, reason: "error" as const, text: "", costUsd: 0 };
  if (!base) {
    fail("reply", tr("还没有可用的连接，请先在设置里添加。", "No connection yet. Add one in the settings."), "—");
    return failed;
  }

  let preset: ApiPreset = { ...base, enableWebSearch: isWebSearchOn(session, base) };
  const speakerName = selectCardMap(now).get(speakerId ?? session.cardId)?.name ?? session.title;
  const place = target.kind === "new" ? {} : { messageId: target.messageId, extends: target.kind === "extend" };
  let stream = openStream("reply", session.id, speakerName, place);
  let runtime: SessionRuntime | undefined;
  let prompt: AssembledPromptPreview | undefined;
  let route: { model: string; reason: string } | undefined;

  const messages = instruction
    ? [...history, instructionMessage(session.id, instruction, (history.at(-1)?.seq ?? -1) + 0.5)]
    : history;
  const assemble = (extra?: Partial<AssembleInput>) =>
    assembleFor(now, session, runtime as SessionRuntime, messages, preset, {
      endsWithInstruction: Boolean(instruction),
      isContinue: target.kind === "extend",
      ...extra,
    });

  const store = async (content: string, extra: Partial<MessageSwipe>) => {
    if (!runtime || !prompt) throw new Error("nothing was sent");
    const { regexScripts: scripts, speaker } = runtime;
    const text = await applyStoredRegex(content, REGEX_PLACEMENT.AI_OUTPUT, session, speaker.name, { scripts });
    const thinking = extra.thinking &&
      (await applyStoredRegex(extra.thinking, REGEX_PLACEMENT.REASONING, session, speaker.name, { scripts }));
    const swipe: MessageSwipe = {
      id: makeId("sw"),
      createdAt: Date.now(),
      routedModel: route?.model,
      routedReason: route?.reason,
      ...extra,
      content: text,
      thinking: thinking || undefined,
    };
    const message = await storeReply(session, runtime, target, history, swipe, stream.close);
    const { sealedCardIds } = runtime;
    sentRequests.set(message.swipes[message.activeSwipeIndex].id, {
      model: preset.model,
      sentAt: swipe.createdAt,
      prompt: sealedCardIds.size ? assemble({ redactSealedCardIds: sealedCardIds }) : prompt,
    });
    if (sentRequests.size > KEPT_REQUESTS) sentRequests.delete(sentRequests.keys().next().value as string);
    // Read again: the chat may have been changed while the reply was written.
    const latest = getState().sessions.find((s) => s.id === session.id) ?? session;
    await patchSession(session.id, {
      memory: captureMemory(latest, content, message.seq),
      lastMessagePreview: stripHiddenForPreview(text),
      variables: prompt.updatedVariables,
      lorebookState: prompt.nextLorebookState,
      updatedAt: Date.now(),
    });
    return { message, swipe };
  };

  try {
    if (!asked) ({ preset, route } = await routeModel(preset, history, session.id, selectSettings(now)));
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
    runtime = await resolveRuntime(now, session, history, speakerId);
    if (runtime.speaker.name !== speakerName) stream = openStream("reply", session.id, runtime.speaker.name, place);
    prompt = assemble();
    const result = await callModel(session, preset, prompt, runtime, stream, signal);
    const text = result.content || stream.get().text;
    const thinking = result.thinking || stream.get().thinking;
    const usage = result.usage ?? stream.usage();

    if (!text.trim()) {
      fail(
        "reply",
        thinking.trim()
          ? tr(
              `模型只写了思考过程（${thinking.length} 字），没有正文。多半是回复长度上限太小，调大后重试。`,
              `The model only wrote its reasoning (${thinking.length} characters). Raise the reply length and try again.`
            )
          : tr(
              "接口连上了，但回复是空的。可能是内容审查、网络中断或节点异常，可以重试或换个模型。",
              "The connection worked but the reply was empty. Try again or switch models."
            ),
        preset.model
      );
      return { ok: false, reason: "empty", text: "", costUsd: usage?.costUsd ?? 0 };
    }

    const tools = stream.get().tools;
    const stored = await store(text, {
      thinking,
      usage,
      toolActivities: tools.length ? tools : undefined,
      webCitations: result.citations?.length ? result.citations : undefined,
    });
    settleCosts(
      preset,
      { messageId: stored.message.id, swipeId: stored.swipe.id },
      usage,
      result.generationId ?? usage?.generationId
    );
    void archiveWhenDue(session.id, preset);
    if (!route) noteAnswer(preset, true);
    return { ok: true, text: stored.swipe.content, costUsd: usage?.costUsd ?? 0 };
  } catch (err) {
    if (!isAbort(err) && !signal.aborted) {
      fail("reply", errorText(err), preset.model);
      return failed;
    }
    const { text, thinking } = stream.get();
    if (text.trim()) await store(text, { thinking, usage: stream.usage() });
    notify(text.trim()
      ? tr("已停止，写好的部分已保留。", "Stopped. What was written is kept.")
      : tr("已停止。", "Stopped."));
    return { ok: false, reason: "aborted", text, costUsd: stream.usage()?.costUsd ?? 0 };
  } finally {
    stream.close();
  }
}

/* What the player can ask for */

/** A line is on its way into the chat. A second tap must not send it twice. */
let sending = false;

export async function sendMessage(
  text: string,
  options: { speakerId?: string; usage?: TokenUsage } = {}
): Promise<void> {
  const session = selectSession(getState());
  if (!session || isBusy() || sending || !text.trim()) return;
  const persona = selectPersona(getState());
  const createdAt = Date.now();
  sending = true;
  let content: string;
  try {
    content = await applyStoredRegex(text, REGEX_PLACEMENT.USER_INPUT, session, persona?.name ?? "");
  } finally {
    sending = false;
  }
  if (getState().activeSessionId !== session.id) return;
  const { messages } = getState();
  const message: ChatMessage = {
    id: makeId("msg"),
    sessionId: session.id,
    role: "user",
    speakerName: persona?.name,
    seq: (messages.at(-1)?.seq ?? -1) + 1,
    activeSwipeIndex: 0,
    createdAt,
    swipes: [{ id: makeId("sw"), content, usage: options.usage, createdAt }],
  };
  await db.messages.put(message);
  await patchSession(session.id, { updatedAt: createdAt, lastMessagePreview: stripHiddenForPreview(content) });
  const history = [...messages, message];
  // Together with the start of the reply: between the two the line would stand there as if nobody answered.
  if (getState().activeSessionId === session.id) setState({ messages: history, composer: "" });
  askAgain = () => requestReply({ speakerId: options.speakerId });
  await reply(session, history, { speakerId: options.speakerId });
}

/** Writes the next reply to the chat as it stands. */
export async function requestReply(options: { speakerId?: string; preset?: ApiPreset } = {}): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  askAgain = () => requestReply({ speakerId: options.speakerId });
  if (session) await reply(session, messages, options);
}

/** Goes on with the story although the player says nothing. */
export async function advanceStory(speakerId?: string): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  const userName = selectPersona(getState())?.name || "旅人";
  askAgain = () => advanceStory(speakerId);
  if (session) {
    await reply(session, messages, {
      speakerId,
      instruction: buildAdvancePrompt({ userName, storyDirection: session.storyDirection }),
    });
  }
}

/** Writes another version of a reply. */
export async function regenerate(messageId: string): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  const target = messages.find((m) => m.id === messageId);
  if (!session || target?.role !== "assistant") return;
  askAgain = () => regenerate(messageId);
  await reply(session, messages.filter((m) => m.seq < target.seq), {
    target: { kind: "version", messageId },
    speakerId: target.speakerCardId,
  });
}

/** Adds to the end of a reply. */
export async function continueReply(messageId: string): Promise<void> {
  const { messages } = getState();
  const session = selectSession(getState());
  const target = messages.find((m) => m.id === messageId);
  if (!session || target?.role !== "assistant") return;
  askAgain = () => continueReply(messageId);
  await reply(session, messages.filter((m) => m.seq <= target.seq), {
    target: { kind: "extend", messageId },
    speakerId: target.speakerCardId,
    instruction:
      "【续写指令】请直接紧接着上一条角色回复的末尾自然续写后续段落，保持相同的语气、人称与文风；不要重复前文，也不要输出额外说明。",
  });
}

/** Opens the connection to every provider and tries again. */
export async function retryWithoutNodeLock(): Promise<void> {
  const preset = selectApiPreset(getState());
  if (!preset || isBusy()) return;
  const unlocked: ApiPreset = {
    ...preset,
    openRouterPureLock: false,
    openRouterProviders: ["Google", "Amazon Bedrock", "Anthropic"],
    updatedAt: Date.now(),
  };
  await saveApiPreset(unlocked);
  await retryLast();
}

export interface Draft {
  text: string;
  usage?: TokenUsage;
}

/**
 * Writes the player's next line into the input box. What was typed there is taken
 * as an outline and comes back when nothing is written.
 */
export async function draftLine(): Promise<Draft | null> {
  const now = getState();
  const session = selectSession(now);
  const preset = selectApiPreset(now);
  if (!session || !preset || isBusy()) return null;
  askAgain = draftLine;
  const outline = now.composer;
  const persona = selectPersona(now);
  const userName = persona?.name || "旅人";
  const { signal } = (controller = new AbortController());
  const stream = openStream("draft", session.id, userName);
  const show = () => setState({ composer: cleanDraft(stream.get().text, userName) });
  try {
    const runtime = await resolveRuntime(now, session, now.messages);
    const instruction = buildDraftPrompt({
      userName,
      charName: runtime.speaker.name,
      outline,
      storyDirection: session.storyDirection,
    });
    const prompt = assembleFor(
      now, session, runtime,
      [...now.messages, instructionMessage(session.id, instruction, (now.messages.at(-1)?.seq ?? -1) + 0.5)],
      preset,
      { endsWithInstruction: true, enableTrailingActionChoices: false, hiddenBlockMode: "raw" }
    );
    const result = await streamChatCompletion(
      { ...preset, enableWebSearch: false },
      prompt.messages,
      {
        ...stream.callbacks,
        onDelta: (d) => {
          stream.callbacks.onDelta(d);
          show();
        },
      },
      signal,
      { sessionId: session.id, priceTable: selectSettings(now).modelPriceTable }
    );
    const text = cleanDraft(result.content || stream.get().text, userName);
    if (!text) {
      setState({ composer: outline });
      fail("draft", tr("这次没有写出内容，可以再试一次。", "Nothing was written. Try again."), preset.model);
      return null;
    }
    setState({ composer: text });
    return { text, usage: result.usage ?? stream.usage() };
  } catch (err) {
    if (!isAbort(err) && !signal.aborted) {
      setState({ composer: outline });
      fail("draft", errorText(err), preset.model);
    } else if (!getState().composer.trim()) {
      setState({ composer: outline });
    }
    return null;
  } finally {
    controller = null;
    stream.close();
  }
}

export const lastReplyText = (): string => activeText(getState().messages.at(-1));

/** Uses the model (lightly) to pick the action choice that best matches the player's desired story direction. */
export async function pickChoiceByDirection(
  choices: readonly string[],
  storyDirection: string
): Promise<{ index: number; usage?: TokenUsage } | null> {
  const now = getState();
  const preset = selectApiPreset(now);
  if (!preset || choices.length < 2 || !storyDirection.trim()) return null;
  const promptText = buildPickChoicePrompt(choices, storyDirection);
  let out = "";
  try {
    const res = await streamChatCompletion(
      { ...preset, maxTokens: 64, thinkingEffort: "off", enablePromptCaching: false, enableWebSearch: false },
      [{ role: "user", content: promptText }],
      {
        onDelta: (d) => {
          out += d;
        },
        onThinkingDelta: () => {},
      },
      undefined,
      { priceTable: selectSettings(now).modelPriceTable }
    );
    const raw = (res.content || out).trim();
    const match = raw.match(/\d+/);
    const idx = match ? Number(match[0]) - 1 : -1;
    if (idx >= 0 && idx < choices.length) {
      return { index: idx, usage: res.usage };
    }
    return null;
  } catch {
    return null;
  }
}
