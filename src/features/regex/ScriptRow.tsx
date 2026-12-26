/** One script in the list. Its controls stand in the order of SillyTavern's `scriptTemplate.html`. */
import { useRef, useState, type ReactNode } from "react";
import { Copy, Ellipsis, FileOutput, Globe, IdCard, Pencil, SlidersHorizontal, Trash2 } from "lucide-react";
import type { RegexScript } from "../../types/models";
import { cx, IconButton, Menu, useUiLanguage, type MenuItem } from "../../ui";
import { copyScript, exportScripts, moveScripts, removeScripts, switchScripts } from "./actions";
import { problemOf, type ScriptGroup } from "./model";
import { Toggle } from "./Toggle";
import { groupName, problemText, summary } from "./words";

export const GROUP_ICONS: Record<ScriptGroup["type"], ReactNode> = {
  global: <Globe />,
  preset: <SlidersHorizontal />,
  scoped: <IdCard />,
};

/** The groups scripts can go to: a protected card takes none. */
export const moveTargets = (groups: readonly ScriptGroup[], from: ReadonlySet<string>): ScriptGroup[] =>
  groups.filter((g) => !g.sealed && (from.size !== 1 || !from.has(g.id)));

/** Line breaks as signs, so that a text of many lines fits in one. */
const oneLine = (text: string): string => text.replace(/\r?\n/g, "\\n").replace(/\t/g, "\\t");

/** On a phone the menu covers the list, so it says whose it is. */
function MoreButton({ name, items }: { name: string; items: ReadonlyArray<MenuItem | false> }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton ref={button} size="small" label={t("更多", "Show more options")} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <Ellipsis />
      </IconButton>
      <Menu open={open} onClose={() => setOpen(false)} anchor={button} title={name} items={items} />
    </>
  );
}

export function ScriptRow({ script, group, groups, handle, canEdit, picked, onPick, onOpen }: {
  script: RegexScript;
  group: ScriptGroup;
  groups: readonly ScriptGroup[];
  handle?: ReactNode;
  canEdit: boolean;
  picked?: boolean;
  /** Given while several scripts are chosen: a tap chooses */
  onPick?: () => void;
  onOpen: () => void;
}) {
  const { t } = useUiLanguage();
  const problem = problemOf(script);
  const text = (
    <span className="row-text">
      <span className="row-title" title={script.scriptName}>{script.scriptName}</span>
      <span className={cx("row-sub", problem && problem !== "empty" && "regex-problem")}>
        {problem ? problemText(problem) : summary(script)}
      </span>
    </span>
  );
  const name = cx("row regex-row", script.disabled && "is-off");

  if (onPick) {
    return (
      <label className={cx(name, "is-picking")} data-script={script.id}>
        <input type="checkbox" className="checkbox" checked={picked ?? false} onChange={onPick} />
        <span className="row-main">{text}</span>
        <span className="row-meta">{script.disabled ? t("已禁用", "Off") : t("已启用", "On")}</span>
      </label>
    );
  }

  const more: Array<MenuItem | false> = [
    ...(canEdit
      ? moveTargets(groups, new Set([group.id])).map((target) => ({
          label: t(`移到${groupName(target, groups)}`, `Move to ${groupName(target, groups)}`),
          icon: GROUP_ICONS[target.type],
          onSelect: () => void moveScripts([script], target),
        }))
      : []),
    canEdit && { label: t("复制一份", "Duplicate"), icon: <Copy />, separated: true, onSelect: () => void copyScript(script, group) },
    { label: t("导出", "Export"), icon: <FileOutput />, onSelect: () => void exportScripts([script]) },
    // The look 2077 has no key for it beside the script
    { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, className: canEdit ? "only-2077" : undefined, onSelect: () => void removeScripts([script]) },
  ];

  return (
    <div className={name} data-script={script.id}>
      {handle}
      <button type="button" className="row-main" onClick={onOpen}>{text}</button>
      {/* What it does, not only where. The row opens the same, so it takes no focus */}
      {script.findRegex && (
        <button type="button" className="regex-what only-2077" tabIndex={-1} aria-hidden onClick={onOpen}>
          <b>{script.findRegex}</b><i /><span>{oneLine(script.replaceString) || t("删掉", "nothing")}</span>
        </button>
      )}
      <span className="row-end">
        <Toggle
          label={script.disabled ? t(`启用「${script.scriptName}」`, `Enable “${script.scriptName}”`) : t(`禁用「${script.scriptName}」`, `Disable “${script.scriptName}”`)}
          checked={!script.disabled}
          onChange={(on) => void switchScripts([script], on)}
        />
        <MoreButton name={script.scriptName} items={more} />
        {canEdit && (
          <>
            <IconButton size="small" className="regex-edit" label={t("编辑脚本", "Edit script")} onClick={onOpen}><Pencil /></IconButton>
            <IconButton size="small" className="regex-remove" label={t("删除脚本", "Delete script")} onClick={() => void removeScripts([script])}><Trash2 /></IconButton>
          </>
        )}
      </span>
    </div>
  );
}
