import { useEffect, useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { formatMoney } from "../../../engine/billing";
import { useFeature, useMode } from "../../../modes/features";
import { openSettings } from "../../../state/navigation";
import { selectSettings } from "../../../state/selectors";
import { notify, useStore } from "../../../state/store";
import { Button, Choices, Disclosure, Field, Note, Section, Select, TextArea, tr, useFieldId, useUiLanguage, getLanguage } from "../../../ui";
import { LocalModels } from "./LocalModels";
import { isUsable, type Migration } from "./useMigration";

const count = (n: number) => n.toLocaleString(getLanguage());

/** First: the text, and who sorts it. */
export function TextStep({ m }: { m: Migration }) {
  const { t } = useUiLanguage();
  const simple = useMode() === "simple";
  const [textId, presetId, modelId] = [useFieldId(), useFieldId(), useFieldId()];
  const paste = async () => {
    try {
      const pasted = await navigator.clipboard.readText();
      if (pasted.trim()) m.setText(m.text.trim() ? `${m.text.trimEnd()}\n\n${pasted}` : pasted);
      else notify(tr("剪贴板里没有文字。", "There is no text to paste."));
    } catch {
      notify(tr("读不到剪贴板，请长按输入框粘贴。", "Can't read the clipboard. Hold the field and paste there."));
    }
  };
  return (
    <>
      <Field
        label={t("原卡的全部文字", "Everything the card says")}
        htmlFor={textId}
        action={<Button kind="plain" size="small" icon={<ClipboardPaste />} onClick={() => void paste()}>{t("粘贴", "Paste")}</Button>}
        help={m.text
          ? t(`${count(m.text.length)} 字。可以接着粘贴下一段。`, `${count(m.text.length)} characters. You can add more.`)
          : t("在 FurryBar 把简介、开场白、回复格式、世界书都复制过来，分几次贴、顺序乱都没关系。", "Copy the summary, the opening, the reply format and the lorebook from FurryBar. In parts and in any order.")}
      >
        <TextArea
          id={textId}
          className="migrate-text"
          rows={8}
          maxRows={12}
          value={m.text}
          onChange={m.setText}
          placeholder={t("角色名称：……\n简介：……\n开场白：……\n世界书：……", "Name: …\nSummary: …\nOpening: …\nLorebook: …")}
        />
      </Field>
      <Section title={t("谁来整理", "Who sorts it")}>
        <Choices
          label={t("谁来整理", "Who sorts it")}
          value={m.way}
          onChange={m.setWay}
          options={[
            {
              value: "ai",
              label: t("让 AI 整理", "The AI"),
              help: t("写得再乱也分得清。全文会发给你的模型，按用量计费。", "It copes with any order. The whole text goes to your model, which costs what a long message costs."),
            },
            {
              value: "local",
              label: t("就在本机拆开", "This device"),
              help: t("马上好，不花钱。原文带「开场白」「世界书」这样的小标题时才分得准。", "Done at once and free. It needs headings such as “开场白” or “世界书” in the text."),
            },
          ]}
        />
        {m.way === "ai" && (simple ? (
          <p className="field-help">
            {isUsable(m.preset) ? t(`会用你现在的模型：${m.model}`, `Uses your current model: ${m.model}`) : t("还没有接好模型。", "No model is connected yet.")}
          </p>
        ) : (
          <>
            <div className="migrate-model">
              <Field label={t("接口", "Connection")} htmlFor={presetId}>
                <Select
                  id={presetId}
                  value={m.preset?.id ?? ""}
                  onChange={m.selectPreset}
                  options={m.presets.map((p) => ({ value: p.id, label: p.name }))}
                />
              </Field>
              <Field label={t("模型", "Model")} htmlFor={modelId}>
                <Select
                  id={modelId}
                  value={m.model}
                  onChange={m.setModel}
                  options={m.models.map((x) => ({ value: x.id, label: x.shortLabel }))}
                />
              </Field>
            </div>
            <Disclosure title={t("没有接口？用自己电脑上的免费模型", "No connection? Use a free model on your computer")}>
              <LocalModels onConnected={m.selectPreset} />
            </Disclosure>
          </>
        ))}
      </Section>
      {m.failure && (
        <Note tone="danger">
          <p>{m.failure.text}</p>
          <p className="note-actions">
            {m.failure.kind === "key"
              ? <Button size="small" onClick={() => void openSettings("api")}>{t("去填 Key", "Add a key")}</Button>
              : <Button size="small" onClick={() => void m.start()}>{t("再试一次", "Try again")}</Button>}
            <Button size="small" onClick={m.sortHere}>{t("改在本机拆开", "Sort it on this device")}</Button>
          </p>
        </Note>
      )}
    </>
  );
}

/** While the model works. */
export function RunStep({ m }: { m: Migration }) {
  const { t } = useUiLanguage();
  const run = m.run;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  if (!run) return null;
  const seconds = Math.max(0, Math.round((now - run.startedAt) / 1000));
  // The model writes everything out again, so the answer is about as long as the text.
  const share = Math.min(0.96, run.received / Math.max(400, m.text.length));
  return (
    <div className="migrate-run" role="status">
      <p className="empty-title">{run.received ? t("正在分段、归位…", "Sorting the parts…") : t("模型在读原文…", "The model is reading…")}</p>
      <div className="migrate-bar" data-waiting={run.received ? undefined : ""} style={{ "--share": share } as React.CSSProperties}><span /></div>
      <p className="field-help figure">
        {t(`已写 ${count(run.received)} 字 · ${seconds} 秒`, `${count(run.received)} characters · ${seconds} s`)}
      </p>
      <p className="field-help">{t("可以先关掉这个窗口，好了会告诉你。", "You can close this window. You will be told when it is done.")}</p>
    </div>
  );
}

/** What came out, to read before it is kept. */
export function ResultStep({ m }: { m: Migration }) {
  const { t } = useUiLanguage();
  const draft = m.draft;
  const showCosts = useFeature("chat.costs");
  const { displayCurrency, currencyRates } = useStore(selectSettings);
  if (!draft) return null;
  const asked = m.way === "ai";
  const parts = [
    { name: t("设定", "Description"), text: [draft.description, draft.personality].filter(Boolean).join("\n\n") },
    { name: t("开场白", "Opening"), text: draft.firstMes },
    { name: t("回复格式", "Reply format"), text: draft.responseFormat },
    { name: t("自由模式", "Free mode"), text: draft.freeModeRules },
  ];
  const { usage } = draft;
  return (
    <>
      <div className="migrate-result">
        <p className="migrate-name">{draft.name}</p>
        <p className="field-help">
          {[
            draft.species,
            draft.cardKind === "world" && t("世界", "World"),
            draft.method === "ai" ? t("AI 整理的", "Sorted by the AI") : t("在本机拆开的", "Sorted on this device"),
            showCosts && usage && t(`花费 ${formatMoney(usage.costUsd || 0, displayCurrency, currencyRates, { estimated: usage.isEstimatedCost })}`, `Cost ${formatMoney(usage.costUsd || 0, displayCurrency, currencyRates, { estimated: usage.isEstimatedCost })}`),
          ].filter(Boolean).join(" · ")}
        </p>
        {draft.tagline && <p className="card-tagline">{draft.tagline}</p>}
      </div>
      {asked && draft.method !== "ai" && (
        <Note tone="warn">{t("模型没有按要求的格式回答，所以改在本机拆开了。看看有没有分错。", "The model did not answer in the right form, so the text was sorted on this device. Check the parts.")}</Note>
      )}
      <div className="migrate-parts">
        {parts.map((part) => part.text ? (
          <Disclosure key={part.name} title={part.name} meta={t(`${count(part.text.length)} 字`, `${count(part.text.length)} characters`)}>
            <p className="migrate-part-text">{part.text}</p>
          </Disclosure>
        ) : (
          <p key={part.name} className="migrate-missing"><span>{part.name}</span><span className="row-meta">{t("原文里没有", "Not in the text")}</span></p>
        ))}
        {draft.lorebooks.length ? (
          <Disclosure title={t("世界书", "Lorebook")} meta={t(`${draft.lorebooks.length} 条`, draft.lorebooks.length === 1 ? "1 entry" : `${draft.lorebooks.length} entries`)}>
            <ul className="migrate-lore">
              {draft.lorebooks.map((entry, i) => (
                <li key={i}><span>{entry.title}</span><p className="field-help">{entry.content.slice(0, 80)}</p></li>
              ))}
            </ul>
          </Disclosure>
        ) : (
          <p className="migrate-missing"><span>{t("世界书", "Lorebook")}</span><span className="row-meta">{t("原文里没有", "Not in the text")}</span></p>
        )}
      </div>
    </>
  );
}
