import { useEffect, useRef, useState } from "react";
import { Paintbrush, Plug, Square } from "lucide-react";
import { formatMoney } from "../../engine/billing";
import { describePicture, paint, paintingPreset, readImageModels, type ImageModel, type PictureKind } from "../../engine/image-gen";
import { fetchOpenRouterImageModels } from "../../engine/platform-http";
import { updateSettings } from "../../state/data";
import { openSettings } from "../../state/navigation";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { errorText, useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, cx, Field, getLanguage, Note, Select, Sheet, Switch, TextArea, useUiLanguage } from "../../ui";
import { asDataUrl, shrink } from "./shrink";
import "./paint.css";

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
  const { displayCurrency, currencyRates } = useStore(selectSettings);
  const imageModel = useStore((s) => s.settings?.imageModel);
  const preset = paintingPreset(presets, active);
  const [models, setModels] = useState<ImageModel[]>();
  const [text, setText] = useState(() => describePicture(card, kind, getLanguage() === "zh-CN"));
  const [redraw, setRedraw] = useState(false);
  const [both, setBoth] = useState(false);
  const [sketches, setSketches] = useState<Sketch[]>([]);
  const [at, setAt] = useState(0);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [error, setError] = useState("");
  const work = useRef<AbortController>(null);
  const made = useRef<string[]>([]);

  const load = () => {
    setError("");
    imageModels().then(setModels, (err: unknown) => setError(t("没拿到生图模型的列表。", "Could not get the list of image models. ") + errorText(err)));
  };
  useEffect(() => {
    if (preset) load();
    return () => {
      work.current?.abort();
      made.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const painting = seconds !== null;
  useEffect(() => {
    if (!painting) return;
    const clock = setInterval(() => setSeconds((s) => (s ?? 0) + 1), 1000);
    return () => clearInterval(clock);
  }, [painting]);

  const choice = models?.filter((m) => current || !m.onlyRedraws) ?? [];
  const model = choice.find((m) => m.id === imageModel) ?? choice[0];
  const from = current && model?.redraws && (redraw || model.onlyRedraws) ? current : undefined;
  const shape = kind === "icon" ? "3:4" : window.innerWidth > window.innerHeight ? "16:9" : "9:16";
  const shown = sketches[at];

  const start = async () => {
    if (!preset || !model || !text.trim()) return;
    const mine = new AbortController();
    work.current = mine;
    setError("");
    setSeconds(0);
    try {
      const result = await paint({
        apiKey: preset.apiKey, model, description: text, shape, signal: mine.signal,
        from: from && (await asDataUrl(await shrink(from, 1024))),
      });
      const picture = await shrink(result.picture, kind === "icon" ? 1024 : 1920);
      if (mine.signal.aborted) return;
      const url = URL.createObjectURL(picture);
      made.current.push(url);
      setSketches((all) => [{ picture, url, costUsd: result.costUsd }, ...all]);
      setAt(0);
    } catch (err) {
      if (mine.signal.aborted) return;
      setError(errorText(err) === "EMPTY_PICTURE"
        ? t("模型没有交出图片，可能是不愿意画这段描述。改几个字，或者换个模型。", "The model sent no picture. It may have refused the description. Change a few words, or try another model.")
        : errorText(err));
    } finally {
      if (work.current === mine) setSeconds(null);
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
        <p>{t("画图用的是 OpenRouter 上的生图模型。先在设置里加一个 OpenRouter 连接，填好 Key。聊天可以继续用别的连接。",
          "Pictures are painted by image models at OpenRouter. First add an OpenRouter connection with its key in the settings. Chats can go on with any other connection.")}</p>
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
            ? <span className="paint-clock"><span className="figure">{t(`${seconds} 秒`, `${seconds} s`)}</span>{t("多半要半分钟到两分钟", "Mostly half a minute to two")}</span>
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
          <Field label={t("画什么", "What to paint")} help={t("会自动加上：不要文字和水印，不要裸露和色情内容。", "Always added: no text or watermarks, no nudity, nothing sexual.")}>
            <TextArea value={text} onChange={setText} rows={4} maxRows={9} disabled={painting} />
          </Field>
          {current && model?.redraws && (
            <Switch label={t("照着现在这张改", "Start from the present picture")} checked={redraw || model.onlyRedraws} disabled={model.onlyRedraws || painting} onChange={setRedraw} />
          )}
          <Field label={t("生图模型", "Image model")} help={t("能画什么、松紧和价钱，各个模型不同。费用算在你的 OpenRouter 账户上。", "What a model paints, refuses and costs differs. It is charged to your OpenRouter account.")}>
            {model
              ? <Select label={t("生图模型", "Image model")} value={model.id} options={choice.map((m) => ({ value: m.id, label: m.name }))} onChange={(id) => void updateSettings({ imageModel: id })} />
              : <p className="field-help">{error ? "—" : t("在拿列表…", "Getting the list…")}</p>}
          </Field>
          {shown && kind === "icon" && <Switch label={t("也用作聊天背景", "Also as the chat background")} checked={both} onChange={setBoth} />}
          {shown?.costUsd !== undefined && <p className="field-help figure">{t("这张花了 ", "This one cost ")}{formatMoney(shown.costUsd, displayCurrency, currencyRates)}</p>}
        </div>
      </div>
    </Sheet>
  );
}
