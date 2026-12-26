import { useSyncExternalStore } from "react";
import type { OpenRouterCreditsInfo } from "../engine/platform-http";
import type { AutopilotStopReason } from "../engine/autopilot";
import type {
  ApiPreset,
  AppSettings,
  CharacterCard,
  ChatMessage,
  ChatSession,
  LorebookEntry,
  Persona,
  PromptPreset,
  RegexScript,
  ToolActivityRecord,
} from "../types/models";

export type Section = "chat" | "discover" | "studio" | "settings";
export type SettingsTab = "look" | "api" | "reading" | "chat" | "cost" | "filter" | "backup" | "about";
export type WorkbenchTab = "card" | "memory" | "lorebook" | "regex" | "prompt" | "persona" | "context";
export type Dialog = "models" | "group" | "migrate";

/** A reply or a drafted line while it is being written. */
export interface Stream {
  kind: "reply" | "draft";
  sessionId: string;
  /** The message that gets another version or a longer end. None: a new message */
  messageId?: string;
  extends?: boolean;
  startedAt: number;
  speakerName: string;
  text: string;
  thinking: string;
  tools: ToolActivityRecord[];
}

export interface GenerationError {
  kind: Stream["kind"];
  message: string;
  model: string;
  time: string;
}

export interface AutopilotState {
  on: boolean;
  phase: "idle" | "countdown" | "acting" | "paused";
  roundsDone: number;
  spentUsd: number;
  /** When the next round starts, while counting down */
  nextAt?: number;
  pausedFor?: AutopilotStopReason;
}

export interface State {
  ready: boolean;
  settings: AppSettings | null;
  cards: CharacterCard[];
  sessions: ChatSession[];
  /** Messages of the open session, in order */
  messages: ChatMessage[];
  lorebooks: LorebookEntry[];
  regexScripts: RegexScript[];
  personas: Persona[];
  promptPresets: PromptPreset[];
  apiPresets: ApiPreset[];

  section: Section;
  activeSessionId: string | null;
  /**
   * On a narrow screen every section shows its list first and one thing from it
   * on a page of its own. Whether that page is open, by section.
   */
  detail: Record<Section, boolean>;
  /** On a wide screen: the list beside the page is hidden */
  sideHidden: boolean;
  settingsTab: SettingsTab;
  workbenchOpen: boolean;
  workbenchTab: WorkbenchTab;
  dialog: Dialog | null;
  /** The card the studio shows */
  studioCardId: string | null;

  /** What the player has typed, for the open session */
  composer: string;
  stream: Stream | null;
  generationError: GenerationError | null;
  autopilot: AutopilotState;
  credits: OpenRouterCreditsInfo | null;
  creditsLoading: boolean;
  toast: { id: number; text: string } | null;
}

export const AUTOPILOT_OFF: AutopilotState = { on: false, phase: "idle", roundsDone: 0, spentUsd: 0 };

let state: State = {
  ready: false,
  settings: null,
  cards: [],
  sessions: [],
  messages: [],
  lorebooks: [],
  regexScripts: [],
  personas: [],
  promptPresets: [],
  apiPresets: [],
  section: "chat",
  activeSessionId: null,
  detail: { chat: false, discover: false, studio: false, settings: false },
  sideHidden: false,
  settingsTab: "look",
  workbenchOpen: false,
  workbenchTab: "card",
  dialog: null,
  studioCardId: null,
  composer: "",
  stream: null,
  generationError: null,
  autopilot: AUTOPILOT_OFF,
  credits: null,
  creditsLoading: false,
  toast: null,
};

const listeners = new Set<() => void>();

export const getState = (): State => state;

export function setState(patch: Partial<State> | ((now: State) => Partial<State>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * Reads from the store. `select` must return the same object as long as nothing
 * it depends on has changed: a field of the state, or a selector made by `derive`.
 */
export function useStore<T>(select: (now: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

/** A selector that computes again only when one of its inputs has changed. */
export function derive<Inputs extends unknown[], Result>(
  inputs: { [K in keyof Inputs]: (now: State) => Inputs[K] },
  compute: (...values: Inputs) => Result
): (now: State) => Result {
  let last: Inputs | undefined;
  let result: Result;
  return (now) => {
    const next = inputs.map((input) => input(now)) as Inputs;
    if (!last || next.some((value, i) => !Object.is(value, last![i]))) {
      result = compute(...next);
      last = next;
    }
    return result;
  };
}

/** Replaces the row with the same id, or adds it. */
export function upsert<T extends { id: string }>(rows: T[], row: T, atStart = false): T[] {
  if (rows.some((r) => r.id === row.id)) return rows.map((r) => (r.id === row.id ? row : r));
  return atStart ? [row, ...rows] : [...rows, row];
}

export const withDetail = (now: State, section: Section, open: boolean): State["detail"] => ({
  ...now.detail,
  [section]: open,
});

export const without = <T extends { id: string }>(rows: T[], id: string): T[] =>
  rows.filter((row) => row.id !== id);

let toastCount = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows a short line at the top of the screen. */
export function notify(text: string): void {
  clearTimeout(toastTimer);
  setState({ toast: { id: ++toastCount, text } });
  toastTimer = setTimeout(() => setState({ toast: null }), Math.min(8000, 2600 + text.length * 60));
}

export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
