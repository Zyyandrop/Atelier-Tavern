/**
 * Runs all rules one after the other on a text and shows every step. After
 * SillyTavern `regex/debugger.html` and `onRegexDebuggerOpenClick` in
 * `regex/index.js` (release 591f1ebe), AGPL-3.0, © SillyTavern contributors.
 * Here the engine itself runs, so trimming, macros and {{match}} count too.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { REGEX_PLACEMENT, traceRegexScripts, type RegexPlacement, type RegexTraceStep } from "../../engine/st-regex";
import { activeText, findLast } from "../../state/selectors";
import { getState, notify } from "../../state/store";
import type { RegexScript } from "../../types/models";
import { Segmented, Sheet, useMedia, useUiLanguage } from "../../ui";
import { sortGroup } from "./actions";
import { DebuggerRules } from "./DebuggerRules";
import { DebuggerSteps } from "./DebuggerSteps";
import { DebuggerInput } from "./DebuggerInput";
import { inOrder, type ScriptGroup } from "./model";
import { useMacros } from "./useMacros";

const ONE_COLUMN = "(max-width: 859px)";

export interface DebuggerRun {
  input: string;
  placement: RegexPlacement;
}

/** What the player changed here, for this window only, until the order is saved. */
interface Draft {
  order: Record<string, string[]>;
  on: Record<string, boolean>;
}
const UNCHANGED: Draft = { order: {}, on: {} };

export function Debugger({ open, onClose, groups, onEdit }: {
  open: boolean;
  onClose: () => void;
  groups: readonly ScriptGroup[];
  onEdit: (script: RegexScript) => void;
}) {
  const { t } = useUiLanguage();
  const narrow = useMedia(ONE_COLUMN);
  const macros = useMacros();
  const [page, setPage] = useState<"rules" | "test">("test");
  const [draft, setDraft] = useState(UNCHANGED);
  const [input, setInput] = useState("");
  const [placement, setPlacement] = useState<RegexPlacement>(REGEX_PLACEMENT.AI_OUTPUT);
  const [run, setRun] = useState<DebuggerRun | null>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(UNCHANGED);
    setRun(null);
    setPage("test");
  }, [open]);

  /** The groups as they stand in this window. A script made meanwhile comes last. */
  const lists = useMemo(
    () =>
      groups.filter((g) => g.scripts.length).map((group) => {
        const ids = draft.order[group.id] ?? [];
        const rest = group.scripts.filter((s) => !ids.includes(s.id));
        return { ...group, scripts: [...inOrder(group.scripts, ids), ...rest] };
      }),
    [groups, draft.order]
  );
  const isOn = (script: RegexScript, group: ScriptGroup) => draft.on[script.id] ?? (group.allowed && !script.disabled);

  const steps = useMemo((): RegexTraceStep[] => {
    if (!run) return [];
    const rules = lists.flatMap((g) => g.scripts.map((s) => ({ ...s, disabled: !isOn(s, g) })));
    return traceRegexScripts(run.input, run.placement, rules, macros);
  }, [run, lists, draft.on, macros]);

  const moved = lists.filter((group) => {
    const saved = groups.find((g) => g.id === group.id)?.scripts ?? [];
    return group.scripts.some((s, i) => s.id !== saved[i]?.id);
  });
  const saveOrder = async () => {
    for (const group of moved) {
      const saved = groups.find((g) => g.id === group.id);
      if (saved) await sortGroup(saved, group.scripts.map((s) => s.id));
    }
    setDraft((now) => ({ ...now, order: {} }));
    notify(t("脚本顺序已保存。", "Regex script order saved."));
  };

  const useLastReply = () => {
    const reply = activeText(findLast(getState().messages, (m) => m.role === "assistant"));
    if (reply) setInput(reply);
    else notify(t("这段对话还没有回复。", "This chat has no reply yet."));
  };
  const showStep = (id: string) => {
    if (!run) return;
    setPage("test");
    requestAnimationFrame(() => {
      const step = results.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`);
      step?.scrollIntoView({ block: "center", behavior: "smooth" });
      step?.focus({ preventScroll: true });
    });
  };

  const count = lists.reduce((sum, g) => sum + g.scripts.length, 0);
  const rules = (
    <DebuggerRules
      lists={lists}
      groups={groups}
      isOn={isOn}
      onSwitch={(id, on) => setDraft((now) => ({ ...now, on: { ...now.on, [id]: on } }))}
      onMove={(group, ids) => setDraft((now) => ({ ...now, order: { ...now.order, [group.id]: ids } }))}
      canSave={moved.length > 0}
      onSave={() => void saveOrder()}
      onEdit={onEdit}
      onShow={showStep}
    />
  );
  const test = (
    <section className="regex-debug-test" aria-label={t("测试区", "Testing Area")} ref={results}>
      <DebuggerInput
        input={input}
        onInput={setInput}
        placement={placement}
        onPlacement={(next) => {
          setPlacement(next);
          if (run) setRun({ ...run, placement: next });
        }}
        onLastReply={useLastReply}
        onRun={() => {
          setRun({ input, placement });
          // On a phone the steps begin below the screen.
          if (narrow) requestAnimationFrame(() => results.current?.querySelector(".regex-debug-part")?.scrollIntoView({ behavior: "smooth" }));
        }}
      />
      {run && <DebuggerSteps steps={steps} input={run.input} />}
    </section>
  );

  return (
    <Sheet open={open} onClose={onClose} size="full" className="regex-debugger" title={t("正则调试器", "Regex Debugger")}>
      {narrow ? (
        <>
          <Segmented
            label={t("正则调试器", "Regex Debugger")}
            value={page}
            options={[
              { value: "test", label: t("测试", "Test") },
              { value: "rules", label: t(`规则 ${count}`, `Rules ${count}`) },
            ]}
            onChange={setPage}
          />
          {page === "test" ? test : rules}
        </>
      ) : (
        <div className="regex-debug-columns">
          {rules}
          {test}
        </div>
      )}
    </Sheet>
  );
}
