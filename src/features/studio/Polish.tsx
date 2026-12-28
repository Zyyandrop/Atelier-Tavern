import { useState } from "react";
import { RotateCw, WandSparkles } from "lucide-react";
import { DEFAULT_CARD_POLISH_OPTIONS, resolveCheapTranslationPreset, type CardPolishMode, type CardPolishOptions } from "../../engine/card-polisher";
import { getAdaptiveModelsForPreset, presetNeedsApiKey, presetSupportsGeminiFlex } from "../../engine/provider-catalog";
import { useFeature } from "../../modes/features";
import { changeContentRating } from "../../state/data";
import { openSettings } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { CharacterCard, ContentRating } from "../../types/models";
import { Button, Checkbox, Choices, Disclosure, Field, Note, Select, Sheet, Switch, TextArea, TextInput, useFieldId, useUiLanguage } from "../../ui";
import { fetchModels } from "../models/ModelList";
import { Compare, useTaking } from "./Compare";
import { number } from "./text";
import { usePolish } from "./usePolish";
import { ratingOptions } from "./Workshop";

/** Light: prose only. Quick translate: cheap small model translates English fields into Chinese. */
const LIGHT: Partial<CardPolishOptions> = {
  mode: "light_polish", injectFurryBarHiddenState: false, injectDirectorComment: false,
  injectChoicesAndFreeMode: false, generateInteractiveOpening: false, generateLorebookSeeds: false,
};

const QUICK_TRANSLATE: Partial<CardPolishOptions> = {
  mode: "quick_translate",
  polishChineseLore: true,
  polishFirstMes: true,
  injectFurryBarHiddenState: false,
  injectDirectorComment: false,
  injectChoicesAndFreeMode: false,
  generateInteractiveOpening: false,
  generateLorebookSeeds: false,
};

export function Polish({ card, open, onClose }: { card: CharacterCard; open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const preset = useStore(selectApiPreset);
  const { contentRating, smallModelConfig } = useStore(selectSettings);
  const blueprint = useFeature("studio.blueprint");
  const [options, setOptions] = useState<CardPolishOptions>({ ...DEFAULT_CARD_POLISH_OPTIONS, ...LIGHT });
  const [model, setModel] = useState("");
  const [maxTokens, setMaxTokens] = useState("32768");
  const [useFlex, setUseFlex] = useState(() => Boolean(preset?.enableGeminiFlex));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState("");
  const polish = usePolish(card);
  const modelOptions = getAdaptiveModelsForPreset(preset);
  const isTranslate = options.mode === "quick_translate";
  const autoCheapModel = preset ? resolveCheapTranslationPreset(preset, smallModelConfig).model : "";
  const chosenForFlex = model || (isTranslate ? autoCheapModel : preset?.model || "");
  const flexSupported = Boolean(preset && presetSupportsGeminiFlex({ ...preset, model: chosenForFlex }));
  const activeModelInfo = modelOptions.find((m) => m.id === chosenForFlex);
  const refreshModels = async () => {
    if (!preset) return;
    setRefreshing(true);
    setRefreshNote("");
    try {
      const { count } = await fetchModels(preset);
      setRefreshNote(count ? t(`已拉取 ${count} 个可用模型。`, `Fetched ${count} models.`) : t("未拉取到新模型，可检查网络或密钥。", "No models returned."));
    } finally {
      setRefreshing(false);
    }
  };
  const { step } = polish;
  const proposal = step.is === "compare" ? step.proposal : null;
  const taking = useTaking(proposal);
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      await polish.apply(taking.changes, taking.entries);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const wish = useFieldId();
  const sample = useFieldId();
  const connected = preset && (!presetNeedsApiKey(preset) || Boolean(preset.apiKey.trim()));
  const chosen = model || (isTranslate ? autoCheapModel : preset?.model || "");
  const four = options.mode === "master_blueprint";
  const nothing = !options.polishChineseLore && !options.polishFirstMes && !options.injectDirectorComment
    && !options.injectFurryBarHiddenState && !options.injectChoicesAndFreeMode && !options.generateLorebookSeeds;

  const tick = (key: { [K in keyof CardPolishOptions]: CardPolishOptions[K] extends boolean ? K : never }[keyof CardPolishOptions], label: string) => (
    <Checkbox checked={options[key]} onChange={(on) => setOptions({ ...options, [key]: on })}>{label}</Checkbox>
  );
  const title = step.is === "compare"
    ? t("改前和改后", "Before and after")
    : t(`润色「${card.name}」`, `Polish “${card.name}”`);

  // One window for all steps: a second one in its place would be closed together with the first.
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      size={proposal ? "full" : "normal"}
      className={proposal ? "studio-compare" : "studio-polish"}
      footer={step.is === "running" ? <Button onClick={polish.stop}>{t("停下", "Stop")}</Button>
        : step.is === "compare" ? (
          <>
            <Button onClick={polish.back}>{t("都不要，重来", "None of it")}</Button>
            <Button kind="primary" busy={busy} disabled={!taking.count} onClick={() => void apply()}>
              {taking.count ? t(`用上这 ${taking.count} 处`, `Use these ${taking.count}`) : t("一处也没选", "Nothing chosen")}
            </Button>
          </>
        ) : (
          <>
            {four && <Button onClick={() => polish.fromTemplate(options)}>{t("只套模板，不用模型", "Template only, no model")}</Button>}
            {!isTranslate && (
              <Button
                disabled={!connected || (!options.polishChineseLore && !options.polishFirstMes)}
                onClick={() => {
                  const next: CardPolishOptions = { ...options, ...QUICK_TRANSLATE };
                  const cheapFlex = Boolean(preset && presetSupportsGeminiFlex({ ...preset, model: autoCheapModel }));
                  void polish.start(next, autoCheapModel, Number(maxTokens), cheapFlex ? useFlex : false);
                }}
              >
                {t("小模型直接汉化", "Quick translate")}
              </Button>
            )}
            <Button kind="primary" icon={<WandSparkles />} disabled={!connected || nothing} onClick={() => void polish.start(options, chosen, Number(maxTokens), flexSupported ? useFlex : false)}>
              {step.failure ? t("再试一次", "Try again") : isTranslate ? t("开始汉化", "Translate") : t("开始", "Start")}
            </Button>
          </>
        )}
    >
      {step.is === "compare" ? (
        <Compare proposal={step.proposal} refused={taking.refused} take={taking.take} />
      ) : step.is === "running" ? (
        <div className="studio-running" role="status">
          <span className="spinner" aria-hidden />
          <p className="studio-running-title">
            {step.statusText
              ? step.statusText
              : step.again
                ? t("第一次写得不完整，正在请它补齐", "The first answer was incomplete, asking for the rest")
                : t(`${step.model} 正在写`, `${step.model} is writing`)}
          </p>
          <p className="field-help">
            {step.letters ? t(`已经写了 ${number(step.letters)} 字`, `${number(step.letters)} characters so far`) : t("等它开口，长卡要一两分钟。", "Waiting for the first words. Long cards take a minute or two.")}
          </p>
          <p className="field-help">{t("写完先给你看，卡片现在不会变。", "You will see the result first. The card does not change now.")}</p>
        </div>
      ) : (
        <div className="studio-stack">
          {step.failure && <Note tone="danger">{t(`没有写成：${step.failure}`, `That did not work: ${step.failure}`)}</Note>}
          {step.stopped && <Note>{t("已经停下，卡片没有变。", "Stopped. The card has not changed.")}</Note>}
          {!connected && (
            <Note action={<Button size="small" onClick={() => void openSettings("api")}>{t("去连接", "Connect")}</Button>}>
              {t("润色要用模型，还没有连接。四段式重写可以先只套模板。", "Polishing needs a model and none is connected. The four-part rewrite also works from a template.")}
            </Note>
          )}
          <Choices<CardPolishMode>
            label={t("做到哪一步", "How far to go")}
            value={options.mode}
            onChange={(mode) => {
              if (mode === "quick_translate") {
                setOptions({ ...options, ...QUICK_TRANSLATE });
                setModel("");
              } else if (mode === "light_polish") {
                setOptions({ ...options, ...LIGHT });
              } else {
                setOptions({ ...options, ...DEFAULT_CARD_POLISH_OPTIONS, customInstruction: options.customInstruction, extraReferenceExample: options.extraReferenceExample });
              }
            }}
            options={[
              { value: "quick_translate", label: t("便宜小模型直接汉化", "Quick translate with cheap model"), help: t(`自动选用轻量模型（当前默认 ${autoCheapModel.split("/").pop() || "小模型"}），把英文开场白、设定、性格、场景逐项译成自然中文，保留标签和 {{user}}。`, `Translates opening and card fields into Chinese using ${autoCheapModel || "a small model"}.`) },
              { value: "light_polish", label: t("只润色文字", "Only the prose"), help: t("设定和开场写得更顺、更有画面，结构不动。", "The text reads better and shows more. The structure stays.") },
              { value: "master_blueprint", label: t("改成四段式长篇卡", "Rewrite as a four-part card"), help: t("推演、状态栏、正文、行动选项，再配几条世界书。", "Planning, status panel, story and choices, with a few lorebook entries.") },
            ]}
          />
          <Field label={t("想往哪个方向改", "Which way to take it")} htmlFor={wish}>
            <TextInput id={wish} value={options.customInstruction} onChange={(customInstruction) => setOptions({ ...options, customInstruction })}
              placeholder={t("偏悬疑，句子短一点，少用形容词", "More mystery, shorter sentences, fewer adjectives")} />
          </Field>
          <Field label={t("改哪些地方", "What to change")}>
            <div className="studio-ticks">
              {tick("polishChineseLore", t("设定写成中文并补细节", "Character, in Chinese and with more detail"))}
              {tick("polishFirstMes", t("故事的第一段", "The first paragraph"))}
              {four && options.polishFirstMes && tick("generateInteractiveOpening", t("第一段后面加编号菜单", "A numbered menu after the first paragraph"))}
              {tick("injectDirectorComment", t("隐藏的推演块", "Hidden planning block"))}
              {tick("injectFurryBarHiddenState", t("状态栏", "Status panel"))}
              {tick("injectChoicesAndFreeMode", t("行动选项和自由行动", "Choices and free play"))}
              {tick("generateLorebookSeeds", t("配几条世界书", "A few lorebook entries"))}
            </div>
          </Field>
          <Disclosure title={t("模型、长度、分级", "Model, length, rating")} meta={chosen.split("/").pop()} className="studio-more">
            <div className="studio-stack">
              <Field
                label={t("用哪个模型", "Model")}
                help={
                  activeModelInfo?.desc
                    ? `${activeModelInfo.tag ? `[${activeModelInfo.tag}] ` : ""}${activeModelInfo.desc}`
                    : undefined
                }
              >
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Select label={t("用哪个模型", "Model")} value={chosen} onChange={setModel}
                      options={modelOptions.map((m) => ({
                        value: m.id,
                        label: m.tag && m.tag !== "接口实时拉取" ? `${m.shortLabel} · ${m.tag}` : (m.shortLabel === m.id ? m.id : `${m.shortLabel} (${m.id})`),
                      }))} />
                  </div>
                  {preset && (
                    <Button size="small" icon={<RotateCw />} busy={refreshing} onClick={() => void refreshModels()}>
                      {t("拉取最新", "Fetch")}
                    </Button>
                  )}
                </div>
                {refreshNote && <p className="field-help" role="status">{refreshNote}</p>}
              </Field>
              <Field label={t("最多写多长", "Longest answer")} help={t("太短会被截断，四段式长卡建议选 32,768 或更高。", "Too short and the answer is cut off. Longer cards benefit from 32,768+.")}>
                <Select label={t("最多写多长", "Longest answer")} value={maxTokens} onChange={setMaxTokens}
                  options={["8192", "16384", "32768", "65536"].map((n) => ({ value: n, label: `${number(Number(n))} token` }))} />
              </Field>
              {flexSupported && (
                <Switch
                  label={t("Google Flex 档位（约半价）", "Google Flex tier (~50% off)")}
                  help={t("官方约五折，适合不急着出结果的万字长卡润色；高峰期可能排队稍慢。", "Half-price sheddable tier. Ideal for long card polishing when a short wait is fine.")}
                  checked={useFlex}
                  onChange={setUseFlex}
                />
              )}
              <Field label={t("分级", "Rating")} help={t("和对话、工坊用同一个设置。", "The same setting as for chats and the workshop.")}>
                <Select<ContentRating> label={t("分级", "Rating")} value={contentRating} onChange={(rating) => void changeContentRating(rating)} options={ratingOptions()} />
              </Field>
              {(four || blueprint) && (
                <Field label={t("照着谁的写法", "A sample to follow")} htmlFor={sample} help={t("只学节奏和栏目，不抄内容。", "Only its rhythm and structure are followed, not its content.")}>
                  <TextArea id={sample} rows={3} value={options.extraReferenceExample} onChange={(extraReferenceExample) => setOptions({ ...options, extraReferenceExample })}
                    placeholder={t("贴一段你喜欢的卡或回复", "Paste a card or a reply you like")} />
                </Field>
              )}
            </div>
          </Disclosure>
        </div>
      )}
    </Sheet>
  );
}
