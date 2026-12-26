import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildCardAndLorebooksFromMigration,
  migrateFurryBarWithAi,
  parseFurryBarRawOffline,
  type FbMigrationDraft,
} from "../../../engine/fb-migrator";
import { getAdaptiveModelsForPreset, presetNeedsApiKey } from "../../../engine/provider-catalog";
import { importMigrated } from "../../../state/library";
import { closeDialog } from "../../../state/navigation";
import { selectApiPreset, selectSettings } from "../../../state/selectors";
import { errorText, getState, notify, useStore } from "../../../state/store";
import type { ApiPreset } from "../../../types/models";
import { tr } from "../../../ui";

export type Way = "ai" | "local";
export type Failure = { kind: "key" | "other"; text: string };

export const isUsable = (preset: ApiPreset | null): boolean =>
  preset !== null && (!presetNeedsApiKey(preset) || Boolean(preset.apiKey.trim()));

/**
 * A card on its way from FurryBar. It lives as long as the app: the window can be
 * closed while the model works, and the text and the result are there afterwards.
 */
export function useMigration() {
  const presets = useStore((s) => s.apiPresets);
  const inUse = useStore(selectApiPreset);
  const [text, setText] = useState("");
  const [chosenWay, setWay] = useState<Way>();
  const [presetId, setPresetId] = useState<string>();
  const [modelId, setModel] = useState<string>();
  const [run, setRun] = useState<{ startedAt: number; received: number; model: string } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [draft, setDraft] = useState<FbMigrationDraft | null>(null);
  const abort = useRef<AbortController | null>(null);

  const preset = presets.find((p) => p.id === presetId) ?? inUse;
  const models = useMemo(() => getAdaptiveModelsForPreset(preset), [preset]);
  const model = modelId ?? (preset?.model || models[0]?.id || "");
  const way = chosenWay ?? (isUsable(preset) ? "ai" : "local");

  useEffect(() => () => abort.current?.abort(), []);

  async function start(): Promise<void> {
    setFailure(null);
    if (way === "local") return setDraft(parseFurryBarRawOffline(text));
    if (!preset || !isUsable(preset)) {
      return setFailure({
        kind: "key",
        text: preset
          ? tr(`「${preset.name}」还没有填 API Key。`, `“${preset.name}” has no API key yet.`)
          : tr("还没有可用的接口。", "There is no connection yet."),
      });
    }
    const controller = new AbortController();
    abort.current = controller;
    setRun({ startedAt: Date.now(), received: 0, model });
    try {
      const done = await migrateFurryBarWithAi({
        rawText: text,
        apiPreset: preset,
        overrideModelId: model,
        overrideMaxTokens: 16384,
        priceTable: selectSettings(getState()).modelPriceTable,
        onProgress: (received) => setRun((now) => now && { ...now, received }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setDraft(done);
      if (getState().dialog !== "migrate") {
        notify(tr(`「${done.name}」整理好了，打开「从 FurryBar 搬过来」就能看到。`, `“${done.name}” is sorted. Open “From FurryBar” to see it.`));
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setFailure({ kind: "other", text: errorText(err) });
        if (getState().dialog !== "migrate") notify(tr("FurryBar 的卡没有整理成功。", "The FurryBar card could not be sorted."));
      }
    } finally {
      abort.current = null;
      setRun(null);
    }
  }

  async function keep(play: boolean): Promise<void> {
    if (!draft) return;
    const { card, lorebooks } = buildCardAndLorebooksFromMigration(draft, selectSettings(getState()).workshopTag);
    try {
      await importMigrated(card, lorebooks, play);
      closeDialog();
      setDraft(null);
      setText("");
    } catch (err) {
      notify(tr(`没能存进来：${errorText(err)}`, `Could not save it: ${errorText(err)}`));
    }
  }

  return {
    text, setText, way, setWay, presets, preset, models, model, setModel, run, failure, draft,
    selectPreset(id: string) {
      setPresetId(id);
      setModel(undefined);
      setFailure(null);
    },
    start,
    stop: () => abort.current?.abort(),
    keep,
    backToText: () => setDraft(null),
    sortHere() {
      setFailure(null);
      setWay("local");
      setDraft(parseFurryBarRawOffline(text));
    },
  };
}

export type Migration = ReturnType<typeof useMigration>;
