import { useEffect, useRef, useState } from "react";
import { rewriteContextSnippetWithAi } from "../../../engine/llm-client";
import { mergeTokenUsages } from "../../../engine/billing";
import { selectSettings } from "../../../state/selectors";
import { errorText, getState } from "../../../state/store";
import type { TokenUsage } from "../../../types/models";
import { tr } from "../../../ui";
import { readyApiPreset } from "./model";

/** Has the model rewrite a text by an instruction. The text before it can be had back. */
export function useRewrite(about: string, text: string, setText: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const [before, setBefore] = useState<string | null>(null);
  const [usage, setUsage] = useState<TokenUsage>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const run = async (instruction: string) => {
    if (busy || !instruction.trim()) return;
    const apiPreset = readyApiPreset();
    setNeedsKey(!apiPreset);
    setFailure("");
    if (!apiPreset) return;
    const mine = new AbortController();
    const { modelPriceTable } = selectSettings(getState());
    request.current = mine;
    setBefore(text);
    setBusy(true);
    try {
      const done = await rewriteContextSnippetWithAi({
        apiPreset,
        sectionLabel: about,
        originalText: text,
        instruction,
        priceTable: modelPriceTable,
        onDelta: setText,
        signal: mine.signal,
      });
      if (!done.content) throw new Error(tr("模型没有写出内容", "The model wrote nothing"));
      setText(done.content);
      setUsage((sum) => mergeTokenUsages([sum, done.usage], modelPriceTable));
    } catch (err) {
      if (!mine.signal.aborted) setFailure(errorText(err));
      // Half a text is worth nothing: keep what was there.
      setText(text);
      setBefore(null);
    } finally {
      request.current = null;
      setBusy(false);
    }
  };

  return {
    run, busy, failure, needsKey, usage,
    stop: () => request.current?.abort(),
    /** Set while the model's version stands in the field */
    undo: before !== null && !busy
      ? () => {
          setText(before);
          setBefore(null);
        }
      : undefined,
  };
}
