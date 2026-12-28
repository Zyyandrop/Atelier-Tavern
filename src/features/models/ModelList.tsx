import { useId, useState } from "react";
import { Check, RotateCw, Search } from "lucide-react";
import { fetchOpenRouterModels, fetchProviderModels } from "../../engine/platform-http";
import {
  detectProviderTemplate,
  getAdaptiveModelsForPreset,
  type ProviderModelItem,
} from "../../engine/provider-catalog";
import { isOpenRouterPreset } from "../../engine/billing";
import { useFeature } from "../../modes/features";
import { patchApiPreset, saveApiPreset } from "../../state/data";
import { getState } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { Button, cx, IconButton, TextInput, useUiLanguage } from "../../ui";
import { useReplyCost } from "./cost";
import { strengths } from "./words";

/** How long a story each model can hold, in tokens. Told only when the list is fetched. */
const contextSizes = new Map<string, number>();

/** Asks the service which models it has, and keeps the answer with the connection. */
export async function fetchModels(preset: ApiPreset): Promise<{ count: number; error?: string }> {
  let ids: string[] = [];
  let error: string | undefined;
  if (isOpenRouterPreset(preset)) {
    const models = await fetchOpenRouterModels();
    models.forEach((m) => contextSizes.set(m.id, m.contextLength));
    ids = models.map((m) => m.id);
  }
  if (!ids.length) {
    const answer = await fetchProviderModels(preset);
    ids = answer.models;
    error = answer.error;
  }
  // The connection may have been changed or deleted while the answer was on its way.
  const now = getState().apiPresets.find((p) => p.id === preset.id);
  if (ids.length && now) await saveApiPreset({ ...now, cachedModels: ids, updatedAt: Date.now() });
  return { count: ids.length, error };
}

const contextWord = (tokens: number) =>
  tokens >= 1e6 ? `${Math.round(tokens / 1e5) / 10}M` : `${Math.round(tokens / 1000)}k`;

const MOST_ROWS = 80;

/** The models of a connection: a few to begin with, all of them with a search. */
export function ModelList({ preset, first = 5 }: { preset: ApiPreset; first?: number }) {
  const { t } = useUiLanguage();
  const dev = useFeature("model.sampling");
  const more = useFeature("model.reasoning");
  const cost = useReplyCost(preset);
  const name = useId();
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");

  const models = getAdaptiveModelsForPreset(preset);
  const current = models.find((m) => m.id === preset.model);
  const top = models.slice(0, first);
  if (current && !top.includes(current)) top.splice(0, top.length, current, ...models.slice(0, first - 1));

  const wanted = query.trim().toLowerCase();
  const found = !all ? top : models.filter((m) => `${m.id} ${m.shortLabel} ${m.tag}`.toLowerCase().includes(wanted));
  const typed = query.trim();
  const unknown = all && typed.length > 2 && !/\s/.test(typed) && !models.some((m) => m.id.toLowerCase() === wanted);

  const choose = (id: string, shortLabel: string) => void patchApiPreset({ model: id, shortLabel });
  const refresh = async () => {
    setBusy(true);
    setAnswer("");
    try {
      const { count, error } = await fetchModels(preset);
      setAnswer(
        count
          ? t(`读到 ${count} 个模型。`, `Found ${count} models.`)
          : t("这家服务没有给出列表。可以在上面直接输入模型的名字。", "This service gave no list. You can type the name of a model above.") +
              (dev && error ? ` ${error}` : "")
      );
    } finally {
      setBusy(false);
    }
  };
  const showAll = () => {
    setAll(true);
    if (!preset.cachedModels?.length) void refresh();
  };

  const row = (model: ProviderModelItem) => {
    const size = contextSizes.get(model.id);
    const about = [model.tag, ...strengths(model), cost(model)].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(" · ");
    return (
      <label key={model.id} className={cx("model-row", model.id === preset.model && "is-current")}>
        <input
          type="radio"
          name={name}
          checked={model.id === preset.model}
          onChange={() => choose(model.id, model.shortLabel)}
        />
        <span className="model-text">
          <span className="model-name">{model.shortLabel}</span>
          {about && <span className="model-about">{about}</span>}
          {model.desc && <span className="field-help" style={{ display: "block" }}>{model.desc}</span>}
          {(dev || !about) && <span className="model-id">{model.id}</span>}
        </span>
        {more && size ? <span className="row-meta">{contextWord(size)}</span> : null}
        <Check className="model-check" aria-hidden />
      </label>
    );
  };

  return (
    <div className="model-list">
      {all && (
        <div className="model-search">
          <Search aria-hidden />
          <TextInput
            type="search"
            autoFocus
            value={query}
            onChange={setQuery}
            aria-label={t("找模型", "Find a model")}
            placeholder={t("找模型，或直接输入名字", "Find a model, or type its name")}
          />
          <IconButton label={t("重新读取列表", "Read the list again")} disabled={busy} onClick={() => void refresh()}>
            {busy ? <span className="spinner" aria-hidden /> : <RotateCw />}
          </IconButton>
        </div>
      )}
      {all && (busy || answer) && (
        <p className="field-help" role="status">{busy ? t("正在读取模型列表…", "Reading the list…") : answer}</p>
      )}
      <div role="radiogroup" aria-label={t("模型", "Model")} className="model-rows">
        {found.slice(0, MOST_ROWS).map(row)}
      </div>
      {unknown && (
        <Button
          className="model-typed"
          onClick={() => {
            const tail = typed.split("/").pop() || typed;
            choose(typed, tail.length > 16 ? `${tail.slice(0, 15)}…` : tail);
            setQuery("");
          }}
        >
          {t(`用「${typed}」`, `Use “${typed}”`)}
        </Button>
      )}
      {found.length > MOST_ROWS && (
        <p className="field-help">
          {t(`还有 ${found.length - MOST_ROWS} 个，输入几个字缩小范围。`, `${found.length - MOST_ROWS} more. Type to narrow the list.`)}
        </p>
      )}
      {all && !found.length && !unknown && !busy && (
        <p className="field-help">{t("没有这样的模型。", "No such model.")}</p>
      )}
      <Button kind="plain" className="model-more" onClick={() => (all ? (setAll(false), setQuery("")) : showAll())}>
        {all ? t("收起", "Show fewer") : t("全部模型", "All models")}
      </Button>
    </div>
  );
}

/** What the catalogue says about the chosen model. */
export function ModelFacts({ preset }: { preset: ApiPreset }) {
  const { t, language } = useUiLanguage();
  const model = detectProviderTemplate(preset)?.models.find((m) => m.id === preset.model);
  if (!model) return null;
  const marks: Array<[string, number]> = [
    [t("文笔", "Prose"), model.prose],
    [t("逻辑", "Logic"), model.logic],
    [t("速度", "Speed"), model.speed],
    [t("放得开", "Freedom"), model.freedom],
  ];
  return (
    <div className="model-facts">
      {language === "zh-CN" && <p className="field-help">{model.desc}</p>}
      <dl className="model-marks">
        {marks.map(([label, mark]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd role="img" aria-label={`${mark} / 5`} style={{ "--mark": mark } as React.CSSProperties} />
          </div>
        ))}
      </dl>
    </div>
  );
}
