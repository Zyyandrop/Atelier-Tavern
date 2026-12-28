import {
  nextAutopilotStep,
  type AutopilotStep,
  type AutopilotStopReason,
} from "../engine/autopilot";
import { transformMessageForDisplay } from "../engine/regex-pipeline";
import type { AutopilotPreferences, TokenUsage } from "../types/models";
import { updateSettings } from "./data";
import {
  advanceStory,
  draftLine,
  isBusy,
  onReply,
  pickChoiceByDirection,
  requestReply,
  sendMessage,
  stopGeneration,
} from "./generation";
import { activeText, selectLastMessage, selectSession, selectSettings } from "./selectors";
import { AUTOPILOT_OFF, getState, setState, type AutopilotState } from "./store";

let timer: ReturnType<typeof setTimeout> | undefined;
let held = true;

const patch = (change: Partial<AutopilotState>) =>
  setState((now) => ({ autopilot: { ...now.autopilot, ...change } }));

function pause(pausedFor: AutopilotStopReason): void {
  clearTimeout(timer);
  patch({ phase: "paused", pausedFor, nextAt: undefined });
}

/** What comes next, as things stand now. */
function decide(): AutopilotStep {
  const now = getState();
  const last = selectLastMessage(now);
  const text = activeText(last);
  return nextAutopilotStep({
    prefs: selectSettings(now).autopilot,
    roundsDone: now.autopilot.roundsDone,
    spentUsd: now.autopilot.spentUsd,
    lastReply: text,
    choices: last?.role === "assistant" ? transformMessageForDisplay(text, []).actionChoices : [],
    typing: Boolean(now.composer.trim()),
    hidden: document.hidden,
  });
}

/**
 * Counts down to the next round. Everything is checked again when the time has
 * come. While held there is no time: the countdown starts when it is let go.
 */
function schedule(): void {
  clearTimeout(timer);
  const step = decide();
  if (step.kind === "stop") return pause(step.reason);
  if (held) return patch({ phase: "countdown", nextAt: undefined, pausedFor: undefined });
  const wait = selectSettings(getState()).autopilot.delaySeconds * 1000;
  patch({ phase: "countdown", nextAt: Date.now() + wait, pausedFor: undefined });
  timer = setTimeout(() => void act(), wait);
}

async function act(): Promise<void> {
  if (isBusy() || getState().autopilot.phase !== "countdown") return;
  const step = decide();
  if (step.kind === "stop") return pause(step.reason);
  patch({ phase: "acting", nextAt: undefined, roundsDone: getState().autopilot.roundsDone + 1 });

  // The player's line stands without an answer: get that first.
  if (selectLastMessage(getState())?.role === "user") return requestReply();
  if (step.kind === "continue") return advanceStory();
  if (step.kind === "choose") {
    const session = selectSession(getState());
    const last = selectLastMessage(getState());
    const direction = session?.storyDirection?.trim() || "";
    const choices = last?.role === "assistant" ? transformMessageForDisplay(activeText(last), []).actionChoices : [];
    if (direction && choices.length > 1) {
      const picked = await pickChoiceByDirection(choices, direction);
      if (getState().autopilot.phase !== "acting") return;
      if (picked) {
        patch({ spentUsd: getState().autopilot.spentUsd + (picked.usage?.costUsd ?? 0) });
        return sendMessage(choices[picked.index], { usage: picked.usage });
      }
    }
    return sendMessage(step.text);
  }

  const draft = await draftLine();
  // Meanwhile the player may have taken over, switched it off or left the room.
  if (getState().autopilot.phase !== "acting") return;
  if (!draft) return pause(getState().generationError ? "error" : "player");
  patch({ spentUsd: getState().autopilot.spentUsd + (draft.usage?.costUsd ?? 0) });
  await sendMessage(draft.text, { usage: draft.usage });
}

export function setAutopilot(on: boolean): void {
  clearTimeout(timer);
  if (!on) {
    if (getState().stream?.kind === "draft") stopGeneration();
    setState({ autopilot: AUTOPILOT_OFF });
    return;
  }
  setState({ autopilot: { ...AUTOPILOT_OFF, on: true } });
  if (!isBusy()) schedule();
}

/**
 * No round starts while the room is not open, or while the player is busy in it:
 * editing, choosing, reading further up. Nothing is written that nobody sees.
 */
export function holdAutopilot(hold: boolean): void {
  if (held === hold) return;
  held = hold;
  if (getState().autopilot.phase === "countdown" && !isBusy()) schedule();
}

/** Another run of as many rounds. */
export function resumeAutopilot(): void {
  patch({ roundsDone: 0, spentUsd: 0 });
  if (!isBusy()) schedule();
}

/** Skips the rest of the countdown. */
export function autopilotNow(): void {
  clearTimeout(timer);
  void act();
}

export const saveAutopilot = (change: Partial<AutopilotPreferences>) =>
  updateSettings({ autopilot: { ...selectSettings(getState()).autopilot, ...change } });

/** The player types. Their words come first: a draft or a countdown gives way. */
export function typeInComposer(composer: string): void {
  const { stream, autopilot } = getState();
  setState({ composer });
  if (stream?.kind === "draft") stopGeneration();
  if (autopilot.on && composer.trim() && (autopilot.phase === "countdown" || stream?.kind === "draft")) {
    pause("typing");
  }
}

/** The player sends a line of their own. The autopilot takes over again after the reply. */
export async function sendFromPlayer(text: string, speakerId?: string, usage?: TokenUsage): Promise<void> {
  clearTimeout(timer);
  if (getState().autopilot.on) setState({ autopilot: { ...AUTOPILOT_OFF, on: true } });
  await sendMessage(text, { speakerId, usage });
}

/** Stops the reply or the draft being written, and the autopilot with it. */
export function stopFromPlayer(): void {
  if (getState().autopilot.on) pause("player");
  stopGeneration();
}

/** Connects the autopilot to the replies and to the app going to the background. */
export function startAutopilotService(): () => void {
  const offReply = onReply(({ sessionId, ok, reason, costUsd }) => {
    const { autopilot, activeSessionId } = getState();
    if (!autopilot.on || sessionId !== activeSessionId) return;
    patch({ spentUsd: autopilot.spentUsd + costUsd });
    if (!ok) return pause(reason === "aborted" ? "player" : (reason ?? "error"));
    // What the player had stopped stays stopped when they rewrite something.
    const { phase, pausedFor } = autopilot;
    if (phase !== "paused" || pausedFor === "error" || pausedFor === "empty") schedule();
  });
  const onVisibility = () => {
    const { on, phase, pausedFor } = getState().autopilot;
    if (!on) return;
    if (document.hidden && phase === "countdown") pause("background");
    else if (!document.hidden && pausedFor === "background" && !isBusy()) schedule();
  };
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    offReply();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
