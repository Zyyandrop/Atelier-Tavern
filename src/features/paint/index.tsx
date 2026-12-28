import { useEffect, useRef, useState } from "react";
import { Dices, Languages, Paintbrush, Plug, Square } from "lucide-react";
import { formatMoney } from "../../engine/billing";
import {
  describePicture,
  detectImageApiFormat,
  paintingPresets,
  paintMany,
  readImageModels,
  resolveImagePromptTranslatorPreset,
  translateImagePromptToEnglish,
  type ImageModel,
  type PictureKind,
} from "../../engine/image-gen";
import { fetchOpenRouterImageModels } from "../../engine/platform-http";
import { updateSettings } from "../../state/data";
import { openSettings } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { errorText, useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, cx, Disclosure, Field, getLanguage, Note, Select, Sheet, Slider, Switch, TextArea, TextInput, useUiLanguage } from "../../ui";
import { asDataUrl, shrink } from "./shrink";
import "./paint.css";

const VENICE_DEFAULT_IMAGE_MODELS: ImageModel[] = [
  { id: "flux-dev", name: "FLUX Dev (Venice)", redraws: false, onlyRedraws: false, shapes: true, supportsSeed: true },
  { id: "hidream", name: "HiDream (Venice)", redraws: false, onlyRedraws: false, shapes: true, supportsSeed: true },
  { id: "venice-sd35", name: "SD 3.5 (Venice)", redraws: false, onlyRedraws: false, shapes: true, supportsSeed: true },
];

const OPENAI_DEFAULT_IMAGE_MODELS: ImageModel[] = [
  { id: "gpt-image-1", name: "gpt-image-1", redraws: false, onlyRedraws: false, shapes: true },
  { id: "dall-e-3", name: "dall-e-3", redraws: false, onlyRedraws: false, shapes: true },
];

let known: Promise<ImageModel[]> | undefined;
/** The list is asked for once. After a failure it is asked for again. */
const imageModels = () =>
  (known ??= fetchOpenRouterImageModels().then(readImageModels).catch((err: unknown) => {
    known = undefined;
    throw err;
  }));

interface Sketch {
  picture: Blob;
  url: string;
  costUsd?: number;
  seed?: number;
}

/** Has a model paint the picture of a card or the background of a chat. Nothing is replaced before the player takes one. */
export function PaintSheet({ open, onClose, card, kind, current, onTake }: {
  open: boolean;
  onClose: () => void;
  card: CharacterCard;
  kind: PictureKind;
  /** What is shown now. The model can start from it. */
  current?: Blob;
  /** `both`: also as the background of the card's chats */
  onTake: (picture: File, both: boolean) => Promise<void> | void;
}) {
  const { t } = useUiLanguage();
  const presets = useStore((s) => s.apiPresets);
  const active = useStore(selectApiPreset);
  const { displayCurrency, currencyRates, smallModelConfig } = useStore(selectSettings);
  const imageModel = useStore((s) => s.settings?.imageModel);
  const candidates = paintingPresets(presets, active);
  const [selectedPresetId, setSelectedPresetId] = useState(() => candidates[0]?.id ?? "");
  const preset = candidates.find((p) => p.id === selectedPresetId) ?? candidates[0] ?? null;
  const format = preset ? (detectImageApiFormat(preset) ?? "openrouter") : "openrouter";
  const translatorPreset = resolveImagePromptTranslatorPreset(presets, active, preset, smallModelConfig);
  const [models, setModels] = useState<ImageModel[]>();
  const [text, setText] = useState(() => describePicture(card, kind, getLanguage() === "zh-CN"));
  const [redraw, setRedraw] = useState(false);
  const [both, setBoth] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [translatedNote, setTranslatedNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [quality, setQuality] = useState("");
  const [outputFormat, setOutputFormat] = useState("");
  const [background, setBackground] = useState("");
  const [customShape, setCustomShape] = useState("");
  const [batchCount, setBatchCount] = useState(1);
  const [negativePrompt, setNegativePrompt] = useState("");
  const [steps, setSteps] = useState(25);
  const [cfgScale, setCfgScale] = useState(7);
  const [seedInput, setSeedInput] = useState("");
  const [sketches, setSketches] = useState<Sketch[]>([]);
  const rollSeed = () => String(Math.floor(Math.random() * 2147483646) + 1);
  const [at, setAt] = useState(0);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [error, setError] = useState("");
  const work = useRef<AbortController>(null);
  const made = useRef<string[]>([]);

  const load = () => {
    setError("");
    if (format === "venice") {
      setModels(VENICE_DEFAULT_IMAGE_MODELS);
      return;
    }
    if (format === "openai_compatible") {
      setModels(OPENAI_DEFAULT_IMAGE_MODELS);
      return;
    }
    imageModels().then(setModels, (err: unknown) => setError(t("没拿到生图模型的列表。", "Could not get the list of image models. ") + errorText(err)));
  };
  useEffect(() => {
    if (preset) load();
    return () => {
      work.current?.abort();
      made.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [format]);

  const painting = seconds !== null;
  useEffect(() => {
    if (!painting) return;
    const clock = setInterval(() => setSeconds((s) => (s ?? 0) + 1), 1000);
    return () => clearInterval(clock);
  }, [painting]);

  const choice = (models?.filter((m) => (current || !m.onlyRedraws) && !/remove-background/i.test(m.id)) ?? []);
  const model = choice.find((m) => m.id === imageModel) ?? choice[0];
  const from = current && model?.redraws && (redraw || model.onlyRedraws) ? current : undefined;
  const defaultShape = kind === "icon" ? "3:4" : window.innerWidth > window.innerHeight ? "16:9" : "9:16";
  const shape = customShape || defaultShape;
  const shown = sketches[at];

  const start = async () => {
    if (!preset || !model || !text.trim()) return;
    const mine = new AbortController();
    work.current = mine;
    setError("");
    setTranslatedNote("");
    setSeconds(0);
    try {
      let promptToSend = text;
      const shouldTranslate = autoTranslate && Boolean(translatorPreset) && /[\u4e00-\u9fff]/.test(text);
      if (shouldTranslate && translatorPreset && model.prefersEnglish !== false) {
        setTranslating(true);
        try {
          const trRes = await translateImagePromptToEnglish({
            translatorPreset,
            description: text,
            kind,
            signal: mine.signal,
          });
          promptToSend = trRes.prompt;
          setTranslatedNote(t(`已用 ${trRes.model.split("/").pop()} 译成英文发给模型`, `Translated to English via ${trRes.model.split("/").pop()}`));
        } catch {
          // Fall back gracefully to original prompt if translation fails
        } finally {
          setTranslating(false);
        }
      }
      if (mine.signal.aborted) return;
      const parsedSeed = seedInput.trim() && /^\d+$/.test(seedInput.trim()) ? Number(seedInput.trim()) : undefined;
      const effectiveSeed = model.supportsSeed ? parsedSeed : undefined;
      const results = await paintMany({
        apiKey: preset.apiKey,
        baseUrl: preset.baseUrl,
        format,
        model,
        description: promptToSend,
        shape,
        resolution: resolution || undefined,
        quality: quality || undefined,
        outputFormat: outputFormat || undefined,
        background: background || undefined,
        count: Math.min(batchCount, model.maxBatch ?? 4),
        seed: effectiveSeed,
        negativePrompt: negativePrompt.trim() || undefined,
        steps: format === "venice" ? steps : undefined,
        cfgScale: format === "venice" ? cfgScale : undefined,
        signal: mine.signal,
        from: from && (await asDataUrl(await shrink(from, 1024))),
      });
      const added: Sketch[] = [];
      for (const item of results) {
        const picture = await shrink(item.picture, kind === "icon" ? 1024 : 1920);
        if (mine.signal.aborted) return;
        const url = URL.createObjectURL(picture);
        made.current.push(url);
        added.push({ picture, url, costUsd: item.costUsd, seed: effectiveSeed });
      }
      if (added.length) {
        setSketches((all) => [...added.reverse(), ...all]);
        setAt(0);
      }
    } catch (err) {
      if (mine.signal.aborted) return;
      setError(errorText(err) === "EMPTY_PICTURE"
        ? t("模型没有交出图片，可能是不愿意画这段描述。改几个字，或者换个模型。", "The model sent no picture. It may have refused the description. Change a few words, or try another model.")
        : errorText(err));
    } finally {
      setTranslating(false);
      if (work.current === mine) setSeconds(null);
    }
  };
  const translateInPlace = async () => {
    if (!translatorPreset || !text.trim() || translating || painting) return;
    setError("");
    setTranslating(true);
    try {
      const trRes = await translateImagePromptToEnglish({ translatorPreset, description: text, kind });
      setText(trRes.prompt);
      setTranslatedNote(t(`已用 ${trRes.model.split("/").pop()} 译成英文，可微调后开始画。`, `Translated via ${trRes.model.split("/").pop()}. Edit if needed.`));
    } catch (err) {
      setError(t("提示词翻译失败：", "Prompt translation failed: ") + errorText(err));
    } finally {
      setTranslating(false);
    }
  };
  const take = async () => {
    if (!shown) return;
    await onTake(new File([shown.picture], `${kind}.jpg`, { type: "image/jpeg" }), both);
    onClose();
  };

  const title = kind === "icon" ? t("画一张角色图片", "Paint a picture") : t("画一张背景", "Paint a background");
  if (!preset) {
    return (
      <Sheet open={open} onClose={onClose} title={title} size="small"
        footer={<Button kind="primary" icon={<Plug />} onClick={() => { onClose(); void openSettings("api"); }}>{t("去添加连接", "Add the connection")}</Button>}>
        <p>{t("画图支持 OpenRouter、Venice.ai 或其他 OpenAI 兼容生图连接。先在设置里添加一个对应连接并填好 Key。聊天可以继续用别的连接。",
          "Pictures can be painted with OpenRouter, Venice.ai, or an OpenAI-compatible connection. Add one with its key in Settings first. Chats can go on with any other connection.")}</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      open={open} onClose={onClose} title={title}
      footer={
        <>
          {painting
            ? <Button icon={<Square />} onClick={() => { work.current?.abort(); setSeconds(null); }}>{t("停下", "Stop")}</Button>
            : <Button kind={shown ? "quiet" : "primary"} icon={<Paintbrush />} disabled={!model || !text.trim()} onClick={() => void start()}>{shown ? t("再画一张", "Paint another") : t("开始画", "Paint")}</Button>}
          {shown && <Button kind="primary" disabled={painting} onClick={() => void take()}>{t("用这张", "Use this one")}</Button>}
        </>
      }
    >
      <div className={cx("paint", kind === "background" && shape === "16:9" && "is-wide")}>
        <div className={cx("paint-paper", painting && "is-painting")} style={{ aspectRatio: shape.replace(":", " / ") }} role="status">
          {shown && <img key={shown.url} src={shown.url} alt={t("画好的图片", "The painted picture")} />}
          {painting
            ? <span className="paint-clock"><span className="figure">{t(`${seconds} 秒`, `${seconds} s`)}</span>{translating ? t("正在用小模型翻译提示词…", "Translating prompt…") : t("多半要半分钟到两分钟", "Mostly half a minute to two")}</span>
            : !shown && <Paintbrush aria-hidden />}
        </div>
        {sketches.length > 1 && (
          <div className="paint-sketches" role="group" aria-label={t("画过的", "Painted so far")}>
            {sketches.map((s, i) => (
              <button key={s.url} type="button" aria-pressed={i === at} aria-label={t(`第 ${sketches.length - i} 张`, `Picture ${sketches.length - i}`)} onClick={() => setAt(i)}><img src={s.url} alt="" /></button>
            ))}
          </div>
        )}
        <div className="paint-order">
          {error && <Note tone="danger" action={!models && <Button onClick={load}>{t("再试", "Try again")}</Button>}>{error}</Note>}
          <Field label={t("画什么", "What to paint")} help={t("会自动加上：不要文字和水印。", "Always added: no text or watermarks.")}>
            <TextArea value={text} onChange={setText} rows={4} maxRows={9} disabled={painting || translating} />
          </Field>
          {translatorPreset && (
            <div style={{ display: "grid", gap: 8 }}>
              <Switch
                label={t("自动用小模型译成英文再画", "Auto-translate prompt to English")}
                help={
                  model?.prefersEnglish === false
                    ? t(`当前模型（Seedream / Qwen 等）原生支持中文，默认直接直出。翻译器：${translatorPreset.model.split("/").pop()}`, `This model handles Chinese natively. Translator: ${translatorPreset.model.split("/").pop()}`)
                    : t(`GPT Image / Grok / Nano Banana / Muse / FLUX 用英文出图更稳。翻译器：${translatorPreset.model.split("/").pop()}`, `English prompts give better results on this model. Translator: ${translatorPreset.model.split("/").pop()}`)
                }
                checked={autoTranslate}
                disabled={painting || model?.prefersEnglish === false}
                onChange={setAutoTranslate}
              />
              {/[\u4e00-\u9fff]/.test(text) && (
                <div>
                  <Button size="small" icon={<Languages />} busy={translating && !painting} disabled={painting} onClick={() => void translateInPlace()}>
                    {t("先译成英文看看", "Translate to English")}
                  </Button>
                </div>
              )}
              {translatedNote && <p className="field-help">{translatedNote}</p>}
            </div>
          )}
          {current && model?.redraws && (
            <Switch label={t("照着现在这张改", "Start from the present picture")} checked={redraw || model.onlyRedraws} disabled={model.onlyRedraws || painting} onChange={setRedraw} />
          )}
          {candidates.length > 0 && (
            <Field label={t("生图服务", "Image provider")}>
              <Select
                label={t("生图服务", "Image provider")}
                value={preset.id}
                options={candidates.map((p) => {
                  const f = detectImageApiFormat(p);
                  const tag = f === "venice" ? "Venice.ai" : f === "openrouter" ? "OpenRouter" : "OpenAI";
                  return { value: p.id, label: `${p.name} (${tag})` };
                })}
                onChange={(id) => {
                  if (!painting) setSelectedPresetId(id);
                }}
              />
            </Field>
          )}
          <Field label={t("生图模型", "Image model")} help={model?.note ? `${model.note}。${t(`费用算在你的 ${preset.name} 账户上。`, `Charged to your ${preset.name} account.`)}` : t(`能画什么、松紧和价钱，各个模型不同。费用算在你的 ${preset.name} 账户上。`, `What a model paints, refuses and costs differs. It is charged to your ${preset.name} account.`)}>
            {model
              ? <Select label={t("生图模型", "Image model")} value={model.id} options={choice.map((m) => ({ value: m.id, label: m.note ? m.note : m.name }))} onChange={(id) => { setResolution(""); setQuality(""); setOutputFormat(""); setBackground(""); setCustomShape(""); void updateSettings({ imageModel: id }); }} />
              : <p className="field-help">{error ? "—" : t("在拿列表…", "Getting the list…")}</p>}
          </Field>
          {model && (
            <Disclosure
              title={t("进阶生图参数（类 ComfyUI）", "Advanced parameters (ComfyUI-style)")}
              meta={[
                customShape || defaultShape,
                batchCount > 1 ? `×${batchCount}` : "",
                resolution,
                quality,
                seedInput ? `Seed ${seedInput}` : "",
              ].filter(Boolean).join(" · ")}
            >
              <div style={{ display: "grid", gap: 12 }}>
                <Field label={t("反向提示词（不想出现的元素）", "Negative prompt (avoid)")} help={format === "venice" ? t("直传 Venice 原生 negative_prompt 字段。", "Sent as Venice native negative_prompt.") : t("会自动以 Avoid: 附在提示词后。", "Appended as Avoid: to the prompt.")}>
                  <TextArea
                    value={negativePrompt}
                    onChange={setNegativePrompt}
                    rows={2}
                    maxRows={4}
                    placeholder={t("例：模糊、畸形手、多余肢体、低画质", "Example: blurry, extra limbs, distorted hands, low quality")}
                    disabled={painting}
                  />
                </Field>
                {model.shapes && (
                  <Field label={t("画幅比例", "Aspect ratio")}>
                    <Select
                      label={t("画幅比例", "Aspect ratio")}
                      value={customShape}
                      options={[
                        { value: "", label: t(`自动（${defaultShape}）`, `Auto (${defaultShape})`) },
                        ...(model.aspectRatios?.length ? model.aspectRatios : ["1:1", "3:4", "4:3", "2:3", "3:2", "9:16", "16:9", "21:9"]).map((r) => ({ value: r, label: r })),
                      ]}
                      onChange={setCustomShape}
                    />
                  </Field>
                )}
                {(model.maxBatch ?? 4) > 1 && (
                  <Field label={t("一次抽几张（Batch）", "Batch count (n)")}>
                    <Select
                      label={t("一次抽几张（Batch）", "Batch count (n)")}
                      value={String(batchCount)}
                      options={Array.from({ length: model.maxBatch ?? 4 }, (_, i) => ({ value: String(i + 1), label: t(`${i + 1} 张`, `${i + 1}`) }))}
                      onChange={(v) => setBatchCount(Number(v) || 1)}
                    />
                  </Field>
                )}
                {model.resolutions && model.resolutions.length > 0 && (
                  <Field label={t("分辨率", "Resolution")}>
                    <Select
                      label={t("分辨率", "Resolution")}
                      value={resolution}
                      options={[
                        { value: "", label: t("默认", "Default") },
                        ...model.resolutions.map((r) => ({ value: r, label: r })),
                      ]}
                      onChange={setResolution}
                    />
                  </Field>
                )}
                {model.qualities && model.qualities.length > 0 && (
                  <Field label={t("画质", "Quality")}>
                    <Select
                      label={t("画质", "Quality")}
                      value={quality}
                      options={[
                        { value: "", label: t("默认", "Default") },
                        ...model.qualities.map((q) => ({ value: q, label: q })),
                      ]}
                      onChange={setQuality}
                    />
                  </Field>
                )}
                {model.outputFormats && model.outputFormats.length > 0 && (
                  <Field label={t("输出格式", "Output format")}>
                    <Select
                      label={t("输出格式", "Output format")}
                      value={outputFormat}
                      options={[
                        { value: "", label: t("默认", "Default") },
                        ...model.outputFormats.map((f) => ({ value: f, label: f.toUpperCase() })),
                      ]}
                      onChange={setOutputFormat}
                    />
                  </Field>
                )}
                {model.backgrounds && model.backgrounds.length > 0 && (
                  <Field label={t("背景模式", "Background")}>
                    <Select
                      label={t("背景模式", "Background")}
                      value={background}
                      options={[
                        { value: "", label: t("默认", "Default") },
                        ...model.backgrounds.map((b) => ({ value: b, label: b })),
                      ]}
                      onChange={setBackground}
                    />
                  </Field>
                )}
                {format === "venice" && (
                  <>
                    <Field label={t("采样步数（Steps）", "Sampling steps")}>
                      <Slider label={t("采样步数", "Steps")} min={10} max={50} step={1} value={steps} format={(n) => String(n)} onChange={setSteps} />
                    </Field>
                    <Field label={t("引导强度（CFG Scale）", "CFG Scale")}>
                      <Slider label={t("引导强度", "CFG Scale")} min={1} max={15} step={0.5} value={cfgScale} format={(n) => n.toFixed(1)} onChange={setCfgScale} />
                    </Field>
                  </>
                )}
                {model.supportsSeed ? (
                  <Field
                    label={t("Seed（随机种子）", "Seed")}
                    help={t("留空每次随机；填数字可固定复现，不满意点「换一个」重画。", "Leave empty for random. Enter a number to reproduce, or roll a new seed.")}
                  >
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <TextInput
                          aria-label={t("Seed（随机种子）", "Seed")}
                          inputMode="numeric"
                          mono
                          value={seedInput}
                          onChange={(v) => setSeedInput(v.replace(/\D+/g, ""))}
                          placeholder={t("留空 = 每次随机", "Empty = random")}
                          disabled={painting}
                        />
                      </div>
                      <Button size="small" icon={<Dices />} disabled={painting} onClick={() => setSeedInput(rollSeed())}>
                        {t("换一个", "Roll")}
                      </Button>
                      {seedInput && (
                        <Button size="small" disabled={painting} onClick={() => setSeedInput("")}>
                          {t("随机", "Random")}
                        </Button>
                      )}
                    </div>
                  </Field>
                ) : (
                  <p className="field-help">
                    {t("当前模型上游不支持固定 Seed（GPT Image / Grok / Nano Banana / Muse 等每次点「再画一张」自动随机出新图）；如需手动换 Seed，可选 Seedream 5.0 Pro / 4.5、Qwen Image、FLUX.2 或 Venice.ai。",
                      "This model does not expose a fixed seed upstream; painting again always produces a new random variation. Choose Seedream 5.0 Pro / 4.5, Qwen Image, FLUX.2, or Venice.ai for explicit seeds.")}
                  </p>
                )}
              </div>
            </Disclosure>
          )}
          {shown && kind === "icon" && <Switch label={t("也用作聊天背景", "Also as the chat background")} checked={both} onChange={setBoth} />}
          {(shown?.costUsd !== undefined || shown?.seed !== undefined) && (
            <p className="field-help figure">
              {[
                shown?.costUsd !== undefined ? `${t("这张花了 ", "This one cost ")}${formatMoney(shown.costUsd, displayCurrency, currencyRates)}` : "",
                shown?.seed !== undefined ? `Seed: ${shown.seed}` : "",
              ].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
