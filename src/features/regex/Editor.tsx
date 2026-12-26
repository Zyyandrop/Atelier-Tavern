/**
 * The editor of one script. Fields, their order and their defaults follow
 * SillyTavern `regex/editor.html` and `onRegexEditorOpenClick` in `regex/index.js`
 * (release 591f1ebe), AGPL-3.0, © SillyTavern contributors.
 */
import { useEffect, useState } from "react";
import { Bug, CircleHelp } from "lucide-react";
import { isMinorObfuscationRegex, type RegexPlacement } from "../../engine/st-regex";
import { saveRegexScripts } from "../../state/data";
import { notify } from "../../state/store";
import type { RegexScript } from "../../types/models";
import {
  Button, Checkbox, confirm, Field, NumberInput, Select, Sheet, TextArea, TextInput, tr, useFieldId, useUiLanguage,
} from "../../ui";
import type { ScriptGroup } from "./model";
import { TestMode } from "./TestMode";
import { DOCS, groupTitle, patternInfo, PLACEMENTS } from "./words";

export interface EditorTarget {
  script: RegexScript;
  group: ScriptGroup;
  isNew: boolean;
}

/** What is typed into a field of code must stay as it is. */
const AS_TYPED = { spellCheck: false, autoCapitalize: "off", autoCorrect: "off", autoComplete: "off" } as const;

const lines = (text: string): string[] => text.split("\n").filter(Boolean);

async function saveDraft(draft: RegexScript): Promise<void> {
  await saveRegexScripts([draft]);
  const missing = [
    !draft.findRegex && tr("没有查找正则表达式", "a find regex isn't present"),
    !draft.placement.length && tr("至少要勾选一个作用范围", "one “Affects” checkbox must be selected"),
  ].filter(Boolean);
  if (missing.length) {
    notify(tr(`已保存，但这条脚本不会起作用：${missing.join("；")}。`, `Saved, but this script will not work: ${missing.join("; ")}.`));
  }
}

export function Editor({ target, onClose }: {
  target: EditorTarget | null;
  onClose: () => void;
}) {
  // Keeps the last one on screen while the window leaves.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);
  return shown && <EditorSheet key={shown.script.id} target={shown} open={target !== null} onClose={onClose} />;
}

function EditorSheet({ target, open, onClose }: {
  target: EditorTarget;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [draft, setDraft] = useState(target.script);
  const [trim, setTrim] = useState(target.script.trimStrings.join("\n"));
  const [testing, setTesting] = useState(false);
  const [refused, setRefused] = useState<"name" | "guard" | null>(null);
  // Opened again after it was changed elsewhere: from the debugger, or by its switch.
  useEffect(() => {
    if (!open) return;
    setDraft(target.script);
    setTrim(target.script.trimStrings.join("\n"));
    setRefused(null);
  }, [open, target]);

  const change = (patch: Partial<RegexScript>) => {
    setDraft((now) => ({ ...now, ...patch }));
    setRefused(null);
  };
  const place = (placement: RegexPlacement, on: boolean) =>
    change({ placement: on ? [...draft.placement, placement].sort((a, b) => a - b) : draft.placement.filter((p) => p !== placement) });

  const result: RegexScript = { ...draft, trimStrings: lines(trim) };
  const changed = JSON.stringify(result) !== JSON.stringify(target.script);
  const info = patternInfo(draft.findRegex, draft.substituteRegex !== 0);
  const rewrites = !draft.markdownOnly && !draft.promptOnly;
  const upsideDown = draft.minDepth !== null && draft.maxDepth !== null && draft.maxDepth < draft.minDepth;

  const close = async () => {
    if (changed) {
      const leave = await confirm({
        title: t("放弃没有保存的更改？", "Discard unsaved changes?"),
        confirm: t("放弃更改", "Discard"),
        cancel: t("继续编辑", "Keep editing"),
        danger: true,
      });
      if (!leave) return;
    }
    onClose();
  };
  const save = () => {
    const problem = !draft.scriptName.trim() ? "name" : isMinorObfuscationRegex(result) ? "guard" : null;
    setRefused(problem);
    if (problem) return document.getElementById(problem === "name" ? `${id}name` : `${id}replace`)?.focus();
    void saveDraft(result);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={() => void close()}
      size="large"
      className="regex-editor"
      title={
        <span className="regex-editor-title">
          {t("正则表达式编辑器", "Regex Editor")}
          <a href={DOCS} target="_blank" rel="noopener noreferrer" className="regex-docs"
            aria-label={t("酒馆的正则说明", "SillyTavern's guide to regex")} title={t("酒馆的正则说明", "SillyTavern's guide to regex")}>
            <CircleHelp />
          </a>
        </span>
      }
      footer={
        <>
          <Button onClick={() => void close()}>{t("取消", "Cancel")}</Button>
          <Button kind="primary" onClick={save}>{t("保存", "Save")}</Button>
        </>
      }
    >
      <div className="regex-editor-top">
        <p className="field-help">
          {target.isNew && t("新建到", "New in ")}{groupTitle(target.group.type)}{target.group.owner && ` · ${target.group.owner}`}
        </p>
        <Button size="small" icon={<Bug />} aria-pressed={testing} className="regex-test-toggle" onClick={() => setTesting(!testing)}>
          {t("测试模式", "Test Mode")}
        </Button>
      </div>
      {testing && <TestMode script={result} />}

      <div className="regex-fields">
        <Field
          label={t("脚本名称", "Script Name")}
          htmlFor={`${id}name`}
          error={refused === "name" && t("没有名称不能保存。", "A script can't be saved without a name.")}
        >
          <TextInput id={`${id}name`} value={draft.scriptName} aria-invalid={refused === "name"} autoComplete="off"
            onChange={(scriptName) => change({ scriptName })} />
        </Field>
        <Field
          label={t("查找正则表达式", "Find Regex")}
          htmlFor={`${id}find`}
          error={info.tone === "danger" && info.text}
          help={info.text}
        >
          {/* One line in SillyTavern. Here a long pattern wraps, but takes no line breaks either. */}
          <TextArea id={`${id}find`} mono rows={1} maxRows={8} value={draft.findRegex} aria-invalid={info.tone === "danger"} {...AS_TYPED}
            onChange={(text) => change({ findRegex: draft.findRegex.includes("\n") ? text : text.replace(/[\r\n]+/g, "") })} />
        </Field>
        <Field
          label={t("替换为", "Replace With")}
          htmlFor={`${id}replace`}
          error={refused === "guard" && t(
            "这条脚本会在存下或发出的内容里把未成年词改写成成年词，不能保存。",
            "This script would disguise minors as adults in what is stored or sent. It can't be saved."
          )}
        >
          <TextArea id={`${id}replace`} mono rows={3} maxRows={14} value={draft.replaceString} {...AS_TYPED}
            aria-invalid={refused === "guard"}
            placeholder={t(
              "用 {{match}} 包含查找到的文本，用 $1、$2 等包含捕获组，用 $<name> 包含命名捕获组。",
              "Use {{match}} to include the matched text from the Find Regex, $1, $2, etc. for numbered capture groups, or $<name> for named capture groups."
            )}
            onChange={(replaceString) => change({ replaceString })} />
        </Field>
        <Field label={t("修剪掉", "Trim Out")} htmlFor={`${id}trim`}>
          <TextArea id={`${id}trim`} mono rows={2} maxRows={8} value={trim} {...AS_TYPED}
            placeholder={t(
              "替换之前，从匹配的文本里去掉这些部分。每行一个。",
              "Globally trims any unwanted parts from a regex match before replacement. Separate each element by an enter."
            )}
            onChange={(text) => { setTrim(text); setRefused(null); }} />
        </Field>
      </div>

      <div className="regex-options">
        <fieldset className="regex-set">
          <legend className="field-label">{t("作用范围", "Affects")}</legend>
          {PLACEMENTS.map((p) => (
            <Checkbox key={p.id} checked={draft.placement.includes(p.id)} onChange={(on) => place(p.id, on)}>
              {p.name()}
              <span className="field-help">{p.about()}</span>
            </Checkbox>
          ))}
          <div className="regex-depths">
            <Field label={t("最小深度", "Min Depth")} htmlFor={`${id}min`}>
              <NumberInput id={`${id}min`} value={draft.minDepth} min={-1} max={9999} step={1} allowEmpty
                placeholder={t("无限", "Unlimited")} onChange={(n) => change({ minDepth: n === null ? null : Math.trunc(n) })} />
            </Field>
            <Field label={t("最大深度", "Max Depth")} htmlFor={`${id}max`}>
              <NumberInput id={`${id}max`} value={draft.maxDepth} min={0} max={9999} step={1} allowEmpty aria-invalid={upsideDown}
                placeholder={t("无限", "Unlimited")} onChange={(n) => change({ maxDepth: n === null ? null : Math.trunc(n) })} />
            </Field>
          </div>
          {upsideDown ? (
            <p className="field-error">{t("最大深度不能小于最小深度，否则不会运行。", "Max must not be below Min, or the script never runs.")}</p>
          ) : (
            <p className="field-help">
              {t("0 是最后一条消息，1 是倒数第二条。只管显示和提示词。", "0 = last message, 1 = the one before it. For display and prompt only.")}
            </p>
          )}
        </fieldset>

        <fieldset className="regex-set">
          <legend className="field-label">{t("其他选项", "Other Options")}</legend>
          <Checkbox checked={draft.disabled} onChange={(disabled) => change({ disabled })}>{t("已禁用", "Disabled")}</Checkbox>
          <Checkbox checked={draft.runOnEdit} onChange={(runOnEdit) => change({ runOnEdit })}>
            {t("在编辑时运行", "Run On Edit")}
            <span className="field-help">{t("修改作用范围内的消息时也运行", "Also when a message it affects is edited")}</span>
          </Checkbox>
          <Field label={t("“查找正则表达式”中的宏", "Macros in Find Regex")} htmlFor={`${id}macros`}>
            <Select
              id={`${id}macros`}
              value={String(draft.substituteRegex)}
              options={[
                { value: "0", label: t("不替换", "Don't substitute") },
                { value: "1", label: t("替换（原始）", "Substitute (raw)") },
                { value: "2", label: t("替换（转义）", "Substitute (escaped)") },
              ]}
              onChange={(mode) => change({ substituteRegex: Number(mode) })}
            />
          </Field>
          <div role="group" aria-labelledby={`${id}only`} className="regex-only">
            <p id={`${id}only`} className="field-label">{t("短暂", "Ephemerality")}</p>
            <Checkbox checked={draft.markdownOnly} onChange={(markdownOnly) => change({ markdownOnly })}>
              {t("仅格式显示", "Alter Chat Display")}
              <span className="field-help">{t("只改聊天里看到的，不改记录", "The chat shows it changed, the record stays")}</span>
            </Checkbox>
            <Checkbox checked={draft.promptOnly} onChange={(promptOnly) => change({ promptOnly })}>
              {t("仅格式提示词", "Alter Outgoing Prompt")}
              <span className="field-help">{t("只改发给模型的，不改记录", "The model gets it changed, the record stays")}</span>
            </Checkbox>
            <p className={rewrites ? "field-help regex-rewrites" : "field-help"}>
              {rewrites
                ? t("两个都没有勾选：脚本会直接改写聊天记录，不能还原。", "Neither is on: the script alters the chat itself, irreversibly.")
                : t("两个都不勾选时，脚本会直接改写聊天记录。", "With neither on, a script alters the chat itself.")}
            </p>
          </div>
        </fieldset>
      </div>

      <div role="group" aria-labelledby={`${id}own`} className="regex-set regex-own">
        <p id={`${id}own`} className="field-label">Atelier</p>
        <Checkbox checked={draft.extractAsStatePanel ?? false}
          onChange={(on) => change({ extractAsStatePanel: on || (target.script.extractAsStatePanel === undefined ? undefined : false) })}>
          {t("放进状态栏", "Move into the status panel")}
          <span className="field-help">
            {t("替换后的内容离开正文，收进消息下面的状态栏。酒馆没有这一项。", "What it puts in leaves the text for the panel below the message. Not in SillyTavern.")}
          </span>
        </Checkbox>
      </div>
    </Sheet>
  );
}
