import { useEffect, useRef, useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { formatMoney } from "../../engine/billing";
import { useFeature } from "../../modes/features";
import { hasAnswered, noteAnswer } from "../../state/connection";
import { openSection } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { ApiPreset } from "../../types/models";
import { Button, Disclosure, useUiLanguage } from "../../ui";
import { modelName } from "./services";
import { testConnection, type TestResult } from "./test-connection";

/** The end of the three steps: does it work, and if not, what helps. */
export function ConnectionTest({ preset }: { preset: ApiPreset }) {
  const { t, language } = useUiLanguage();
  const { displayCurrency, currencyRates } = useStore(selectSettings);
  const details = useFeature("settings.customEndpoint");
  const [result, setResult] = useState<TestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);

  // A result belongs to what was tested. Anything else makes it old.
  const tested = [preset.id, preset.apiKey, preset.baseUrl, preset.protocol, preset.model].join("\n");
  useEffect(() => {
    setResult(null);
    setBusy(false);
    return () => running.current?.abort();
  }, [tested]);

  const test = async () => {
    const mine = new AbortController();
    running.current = mine;
    setResult(null);
    setBusy(true);
    const answer = await testConnection(preset, mine.signal);
    if (mine.signal.aborted) return;
    noteAnswer(preset, answer.ok);
    setResult(answer);
    setBusy(false);
  };
  // It has the main style only while one does not know whether the connection works.
  const works = result ? result.ok : hasAnswered(preset);
  const seconds = (n: number) => n.toLocaleString(language, { maximumFractionDigits: 1 });

  return (
    <div className="connection-test">
      <div className="connection-test-actions">
        <Button kind={works ? "quiet" : "primary"} size={works ? "normal" : "large"} busy={busy} onClick={() => void test()}>
          {busy ? t("正在等回音…", "Waiting for an answer…") : result ? t("再测一次", "Test again") : t("测试连接", "Test the connection")}
        </Button>
        {result?.ok && (
          <Button kind="primary" onClick={() => openSection("chat")}>{t("去聊天", "Go to the chats")}</Button>
        )}
      </div>
      <div role="status">
        {!result && !busy && (
          <p className="field-help">{t("发一句很短的话，看看有没有回音。几乎不花钱。", "Sends one very short message to see if an answer comes. Costs next to nothing.")}</p>
        )}
        {result?.ok && (
          <div className="test-result is-good">
            <Check aria-hidden />
            <div>
              <p className="test-title">{t("连上了", "It works")}</p>
              <p>
                {t(`${modelName(preset)} 在 ${seconds(result.seconds)} 秒里回了话`, `${modelName(preset)} answered in ${seconds(result.seconds)} seconds`)}
                {details && result.costUsd !== undefined &&
                  t("，花了 ", ", for ") + formatMoney(result.costUsd, displayCurrency, currencyRates, { estimated: true })}
                {t("。", ".")}
              </p>
            </div>
          </div>
        )}
        {result && !result.ok && (
          <div className="test-result is-bad">
            <TriangleAlert aria-hidden />
            <div>
              <p className="test-title">{result.why}</p>
              <p>{result.todo}</p>
              {result.raw && (
                <Disclosure title={t("服务的原话", "What the service said")}>
                  <p className="test-raw mono">{result.raw}</p>
                </Disclosure>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
