import { useMemo, useState } from "react";
import type { RegexTraceStep } from "../../engine/st-regex";
import { getLanguage, Segmented, Select, useUiLanguage } from "../../ui";
import { countsOf, piecesOf, type Counts } from "./diff";
import { MessagePreview } from "./MessagePreview";

type View = "replace" | "highlight";

const number = (n: number): string => n.toLocaleString(getLanguage());

function Metrics({ counts, total }: { counts: Counts; total?: boolean }) {
  const { t } = useUiLanguage();
  return (
    <span className="regex-metrics">
      <span>{total ? t("共捕获", "Total Captured:") : t("捕获", "Captured:")} {number(counts.captured)}</span>
      <span>{total ? t("共增加", "Total Added:") : t("增加", "Added:")} +{number(counts.added)}</span>
      <span>{total ? t("共移除", "Total Removed:") : t("移除", "Removed:")} −{number(counts.removed)}</span>
    </span>
  );
}

function Step({ step, at, view }: { step: RegexTraceStep; at: number; view: View }) {
  const { t } = useUiLanguage();
  const { script, skipped, replaced, after } = step;
  const why = skipped
    ? {
        disabled: t("已关闭，跳过", "Skipped: switched off"),
        placement: t("作用范围不包括这类文本，跳过", "Skipped: doesn't affect this kind of text"),
        guard: t("把未成年词改写成成年词，不会运行", "Never runs: disguises minors as adults"),
        invalid: script.findRegex
          ? t("查找正则表达式无效，跳过", "Skipped: invalid find regex")
          : t("没有查找正则表达式，跳过", "Skipped: no find regex"),
      }[skipped]
    : !replaced.length
      ? t("没有匹配，文本不变", "No match, nothing changed")
      : null;
  return (
    <li className={why ? "regex-step is-idle" : "regex-step"} data-step={script.id} tabIndex={-1}>
      <div className="regex-step-head">
        <span className="regex-step-at">{at}</span>
        <span className="regex-step-text">
          <strong className="regex-step-name">{script.scriptName}</strong>
          {why ? <span className="regex-step-why">{why}</span> : <Metrics counts={countsOf(step)} />}
        </span>
      </div>
      {!why && (
        <pre className="regex-output">
          {view === "replace"
            ? after || <span className="regex-void">{t("空", "Empty")}</span>
            : piecesOf(step).map((piece, i) =>
                piece.kind === "same" ? piece.text
                : piece.kind === "gone" ? <del key={i} className="regex-gone">{piece.text}</del>
                : piece.kind === "new" ? <ins key={i} className="regex-new">{piece.text}</ins>
                : <mark key={i} className="regex-kept">{piece.text}</mark>
              )}
        </pre>
      )}
    </li>
  );
}

export function DebuggerSteps({ steps, input }: { steps: readonly RegexTraceStep[]; input: string }) {
  const { t } = useUiLanguage();
  const [view, setView] = useState<View>("replace");
  const [render, setRender] = useState<"text" | "message">("text");
  const output = steps.at(-1)?.after ?? input;
  const total = useMemo(
    () => steps.map(countsOf).reduce(
      (sum, c) => ({
        matches: sum.matches + c.matches, captured: sum.captured + c.captured, added: sum.added + c.added, removed: sum.removed + c.removed,
      }),
      { matches: 0, captured: 0, added: 0, removed: 0 }
    ),
    [steps]
  );
  return (
    <>
      <section className="regex-debug-part">
        <header className="regex-debug-head">
          <h3 className="section-title">{t("逐步转换", "Step-by-step Transformation")}</h3>
          <Segmented
            label={t("每一步怎么显示", "How steps are shown")}
            value={view}
            options={[
              { value: "replace", label: t("替换", "Replace") },
              { value: "highlight", label: t("高亮", "Highlight") },
            ]}
            onChange={setView}
          />
        </header>
        {steps.length ? (
          <ol className="regex-steps">{steps.map((step, i) => <Step key={step.script.id} step={step} at={i + 1} view={view} />)}</ol>
        ) : (
          <p className="regex-none">{t("没有正则规则", "No regex rules found")}</p>
        )}
      </section>
      <section className="regex-debug-part" aria-live="polite">
        <header className="regex-debug-head">
          <h3 className="section-title">{t("最终输出", "Final Output")}</h3>
          <Select
            label={t("最终输出怎么显示", "How the final output is shown")}
            value={render}
            options={[
              { value: "text", label: t("显示为文本", "Render as Text") },
              { value: "message", label: t("显示为消息", "Render as Message") },
            ]}
            onChange={setRender}
          />
        </header>
        <Metrics counts={total} total />
        {render === "message"
          ? <MessagePreview text={output} />
          : <pre className="regex-output regex-final">{output || <span className="regex-void">{t("空", "Empty")}</span>}</pre>}
      </section>
    </>
  );
}
