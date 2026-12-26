import { useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { DEFAULT_LOCAL_NSFW_AVOID_LIST, formatFilterTagWithZh } from "../../engine/content-rating";
import { fetchFilterConfig, saveFilterConfig, verifyChubApiKey } from "../../engine/platform-http";
import { useFeature } from "../../modes/features";
import { updateSettings, updateSmallModel } from "../../state/data";
import { openSection, openSettings } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { errorText, notify, useStore } from "../../state/store";
import type { DiscoverFilterConfig, SmallModelMode } from "../../types/models";
import {
  Button, Choices, Empty, Field, NumberInput, Section, Switch, TextInput, useFieldId, useSavedText, useUiLanguage,
} from "../../ui";
import { KeyField } from "./KeyField";
import { WordList } from "./WordList";

/** The rules lie with the local server, or on the phone itself. Every change is saved at once. */
function useFilterRules() {
  const [rules, setRules] = useState<DiscoverFilterConfig | null>(null);
  const [failure, setFailure] = useState("");
  const latest = useRef(rules);
  const load = async () => {
    setFailure("");
    try {
      setRules((latest.current = await fetchFilterConfig()));
    } catch (err) {
      setFailure(errorText(err));
    }
  };
  useEffect(() => void load(), []);
  const change = async (patch: Partial<DiscoverFilterConfig>) => {
    const before = latest.current;
    if (!before) return;
    const next = { ...before, ...patch };
    setRules((latest.current = next));
    try {
      await saveFilterConfig(next);
    } catch (err) {
      // Shows what is really in force, and not what was wished for.
      if (latest.current === next) setRules((latest.current = before));
      notify(errorText(err));
    }
  };
  return { rules, failure, load, change };
}

function ChubKey({ rules, onSave }: { rules: DiscoverFilterConfig; onSave: (key: string) => void }) {
  const { t } = useUiLanguage();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);
  const key = rules.chubApiKey ?? "";
  const check = async () => {
    setBusy(true);
    const { ok, unlockedNsfwCount, message } = await verifyChubApiKey(key);
    setAnswer({ ok: ok && unlockedNsfwCount > 0, text: message });
    setBusy(false);
  };
  return (
    <Section
      title={t("Chub 的密钥", "Key for Chub")}
      about={t("可以不填。Chub 对没登录的人隐藏一部分成人卡，填了才看得全。", "Optional. Chub hides some adult cards from visitors; a key shows them all.")}
    >
      <KeyField label={t("Chub 的密钥", "Key for Chub")} value={key} placeholder="CH-…" onSave={(next) => { setAnswer(null); onSave(next); }} />
      <div className="settings-actions">
        <Button busy={busy} disabled={!key} onClick={() => void check()}>{t("试一下", "Check it")}</Button>
        <a className="ext-link" href="https://chub.ai/login" target="_blank" rel="noopener noreferrer">
          {t("去 Chub 登录", "Sign in to Chub")}<ArrowUpRight aria-hidden />
        </a>
      </div>
      {answer && <p className={answer.ok ? "field-help" : "field-error"} role="status">{answer.text}</p>}
    </Section>
  );
}

function SmallText({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (value: string) => void; placeholder: string }) {
  const id = useFieldId();
  const field = useSavedText(value, (text) => onSave(text.trim()));
  return <Field label={label} htmlFor={id}><TextInput id={id} {...field} mono spellCheck={false} placeholder={placeholder} /></Field>;
}

function SmallModel() {
  const { t } = useUiLanguage();
  const { smallModelConfig: small } = useStore(selectSettings);
  const modes: Array<{ value: SmallModelMode; label: string; help: string }> = [
    { value: "auto", label: t("自动", "Automatic"), help: t("有密钥就用便宜的小模型，没有就用内置规则。", "A cheap small model if there is a key, otherwise the built-in rules.") },
    { value: "openrouter_small", label: t("OpenRouter 上的小模型", "A small model on OpenRouter"), help: t("最准，看一批卡不到一分钱。", "The most accurate, for less than a cent a page.") },
    { value: "local_ollama", label: t("自己电脑上的小模型", "A small model on your computer"), help: t("不花钱，不联网。", "Free and offline.") },
    { value: "free_builtin", label: t("只用内置规则", "Built-in rules only"), help: t("不用任何模型。", "Uses no model at all.") },
  ];
  return (
    <Section title={t("小模型帮手", "Small model helper")} about={t("替你翻译英文卡，认出不是兽人的卡，也整理长期记忆。", "Translates cards, finds those that aren't about beast people, and tidies the long-term memory.")}>
      <Choices label={t("小模型帮手", "Small model helper")} value={small.mode} options={modes} onChange={(mode) => void updateSmallModel({ mode })} />
      <div className="settings-fields">
        {(small.mode === "auto" || small.mode === "openrouter_small") && (
          <SmallText label={t("OpenRouter 小模型的 ID", "ID of the model on OpenRouter")} value={small.openRouterSmallModel} placeholder="google/gemini-3.8-flash"
            onSave={(openRouterSmallModel) => void updateSmallModel({ openRouterSmallModel })} />
        )}
        {(small.mode === "auto" || small.mode === "local_ollama") && (
          <>
            <SmallText label={t("电脑上小模型的名字", "Name of the model on your computer")} value={small.localModel} placeholder="qwen3:4b"
              onSave={(localModel) => void updateSmallModel({ localModel })} />
            <SmallText label={t("它的地址", "Its address")} value={small.localBaseUrl} placeholder="http://127.0.0.1:11434/v1"
              onSave={(localBaseUrl) => void updateSmallModel({ localBaseUrl })} />
          </>
        )}
      </div>
      <Switch
        label={t("挡掉只有兽耳的人类", "Leave out humans with animal ears")}
        help={t("画风、篇幅和翻译在工坊的筛选里改。", "Style, length and translation are among the filters of the workshop.")}
        checked={small.strictAntiFakeFurry}
        onChange={(strictAntiFakeFurry) => void updateSmallModel({ strictAntiFakeFurry })}
      />
      <Button kind="plain" className="step-more" onClick={() => openSection("discover")}>{t("去工坊", "To the workshop")}</Button>
    </Section>
  );
}

export function FilterPage() {
  const { t, language } = useUiLanguage();
  const { rules, failure, load, change } = useFilterRules();
  const { contentRating, blockedAuthors } = useStore(selectSettings);
  const helper = useFeature("settings.smallModel");
  const id = useFieldId();
  const show = (word: string) => (language === "en" ? word : formatFilterTagWithZh(word));
  return (
    <>
      {failure && (
        <Empty title={t("读不到过滤规则", "The filter rules can't be read")} text={failure}>
          <Button onClick={() => void load()}>{t("重试", "Try again")}</Button>
        </Empty>
      )}
      {rules && (
        <Section title={t("什么卡能进来", "Which cards may come in")}>
          <div className="models-pair">
            <Field label={t("设定至少", "Card at least")} htmlFor={`${id}-tokens`} help="tokens">
              <NumberInput id={`${id}-tokens`} value={rules.minTokens} min={0} step={100} onChange={(n) => void change({ minTokens: Math.round(n ?? 0) })} />
            </Field>
            <Field label={t("开场白至少", "Opening at least")} htmlFor={`${id}-first`} help={t("个字符", "characters")}>
              <NumberInput id={`${id}-first`} value={rules.minFirstMesLength} min={0} step={50} onChange={(n) => void change({ minFirstMesLength: Math.round(n ?? 0) })} />
            </Field>
          </div>
          <div className="settings-switches">
            <Switch label={t("只收兽人卡", "Beast people only")} checked={rules.requireFurryOnly} onChange={(requireFurryOnly) => void change({ requireFurryOnly })} />
            <Switch label={t("只收带世界书的卡", "Only cards with a lorebook")} checked={rules.requireLorebookDefault} onChange={(requireLorebookDefault) => void change({ requireLorebookDefault })} />
          </div>
          <p className="field-help">
            {contentRating.startsWith("18+")
              ? t(`分级是 ${contentRating.replace("_intense", " 慎选")}，成人卡会显示。`, `The rating is ${contentRating.replace("_intense", " unfiltered")}, so adult cards are shown.`)
              : t(`分级是 ${contentRating}，成人卡不会显示。`, `The rating is ${contentRating}, so adult cards are not shown.`)}
            <Button kind="plain" size="small" onClick={() => void openSettings("chat")}>{t("改分级", "Change the rating")}</Button>
          </p>
        </Section>
      )}
      <Section title={t("屏蔽", "Blocked")}>
        <WordList
          title={t("屏蔽的作者", "Blocked authors")}
          about={t("他们的卡不再出现在工坊里。", "Their cards no longer appear in the workshop.")}
          words={blockedAuthors}
          onChange={(authors) => void updateSettings({ blockedAuthors: authors })}
          placeholder={t("作者的名字", "Name of an author")}
          empty={t("还没有屏蔽谁。", "Nobody is blocked.")}
        />
        {rules && (
          <>
            <WordList
              title={t("成人卡里的雷点", "Themes to avoid in adult cards")}
              about={t("分级是 18+ 时生效。18+ 慎选不看这张清单。", "Used at 18+. The unfiltered rating ignores it.")}
              words={rules.nsfwAvoidList ?? DEFAULT_LOCAL_NSFW_AVOID_LIST}
              onChange={(nsfwAvoidList) => void change({ nsfwAvoidList })}
              show={show}
              fallback={DEFAULT_LOCAL_NSFW_AVOID_LIST}
              placeholder={t("词，可以一次贴好几个", "Words, several at once")}
              empty={t("清单是空的，什么都不挡。", "The list is empty.")}
            />
            <WordList
              title={t("全年龄的屏蔽词", "Blocked words for all ages")}
              about={t("分级是 12+ 和 16+ 时生效。", "Used at 12+ and 16+.")}
              words={rules.blacklist}
              onChange={(blacklist) => void change({ blacklist })}
              show={show}
              placeholder={t("词，可以一次贴好几个", "Words, several at once")}
              empty={t("清单是空的，什么都不挡。", "The list is empty.")}
            />
          </>
        )}
      </Section>
      {rules && <ChubKey rules={rules} onSave={(chubApiKey) => void change({ chubApiKey })} />}
      {helper && <SmallModel />}
    </>
  );
}
