import { useEffect, useRef, useState } from "react";
import { mergeTokenUsages } from "../../../engine/billing";
import {
  DEFAULT_PERSONA_GEN_CONFIG,
  defaultNsfwTierForRating,
  PERSONA_NSFW_TIERS,
  streamPersonaAssistantTurn,
  type PersonaChatTurn,
  type PersonaGenConfig,
} from "../../../engine/persona-generator";
import { selectApiPreset, selectCard, selectSettings } from "../../../state/selectors";
import { errorText, getState, useStore } from "../../../state/store";
import type { ThinkingEffort } from "../../../types/models";
import { tr } from "../../../ui";
import { noKeyText, readyApiPreset } from "../parts/model";

export interface Live {
  text: string;
  thinking: string;
  startedAt: number;
}

/**
 * The talk in which the model writes a persona. It lives in the tab, so that the
 * window can be closed and opened again without losing it.
 */
export function usePersonaDraft() {
  const settings = useStore(selectSettings);
  const preset = useStore(selectApiPreset);
  const card = useStore(selectCard);
  const [config, setConfig] = useState<PersonaGenConfig>(() => ({
    ...DEFAULT_PERSONA_GEN_CONFIG,
    worldMode: card ? "current_card" : "standard",
    nsfwTier: defaultNsfwTierForRating(settings.contentRating),
  }));
  const [model, setModel] = useState("");
  const [maxTokens, setMaxTokens] = useState(Math.max(16384, preset?.maxTokens ?? 0));
  const [thinking, setThinking] = useState<ThinkingEffort>("off");
  const [turns, setTurns] = useState<PersonaChatTurn[]>([]);
  const [live, setLive] = useState<Live | null>(null);
  const [failure, setFailure] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  /** False when nothing could be sent. */
  const answer = async (history: PersonaChatTurn[]): Promise<boolean> => {
    if (live) return false;
    const apiPreset = readyApiPreset();
    if (!apiPreset) {
      setFailure(noKeyText());
      return false;
    }
    const now: Live = { text: "", thinking: "", startedAt: Date.now() };
    const mine = new AbortController();
    request.current = mine;
    setTurns(history);
    setFailure("");
    setLive(now);
    const show = (patch: Partial<Live>) => setLive({ ...Object.assign(now, patch) });
    const keep = (reply: Omit<PersonaChatTurn, "role">) => setTurns([...history, { role: "assistant", ...reply }]);
    try {
      const done = await streamPersonaAssistantTurn({
        apiPreset,
        overrideModelId: model || apiPreset.model,
        overrideMaxTokens: maxTokens,
        thinkingEffort: thinking,
        config,
        contentRating: PERSONA_NSFW_TIERS.find((tier) => tier.id === config.nsfwTier)!.syncedRating,
        currentCard: selectCard(getState()),
        history,
        priceTable: selectSettings(getState()).modelPriceTable,
        onDelta: (full) => show({ text: full }),
        onThinkingDelta: (full) => show({ thinking: full }),
        signal: mine.signal,
      });
      const written = (done.content || now.text).trim();
      if (!written) throw new Error(tr("模型没有写出内容，再试一次或换个模型。", "The model wrote nothing. Try again, or another model."));
      keep({ content: written, thinking: done.thinking || undefined, usage: done.usage });
    } catch (err) {
      // What was written before the stop is worth keeping.
      if (now.text.trim()) keep({ content: now.text.trim(), thinking: now.thinking || undefined });
      if (!mine.signal.aborted) setFailure(errorText(err));
    } finally {
      request.current = null;
      setLive(null);
    }
    return true;
  };

  const say = (text: string) => answer([...turns, { role: "user", content: text.trim() }]);
  const answers = turns.filter((turn) => turn.role === "assistant");
  return {
    config,
    setConfig: (patch: Partial<PersonaGenConfig>) => setConfig((now) => ({ ...now, ...patch })),
    model: model || preset?.model || "", setModel,
    maxTokens, setMaxTokens,
    thinking, setThinking,
    turns, answers, live, failure, say,
    /** Asks again, after an error */
    retry: () => answer(turns),
    usage: mergeTokenUsages(answers.map((turn) => turn.usage), settings.modelPriceTable),
    stop: () => request.current?.abort(),
    clear: () => {
      setTurns([]);
      setFailure("");
    },
  };
}

export type PersonaDraft = ReturnType<typeof usePersonaDraft>;
