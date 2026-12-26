import { Pencil } from "lucide-react";
import type { RegexScript } from "../../types/models";
import { Button, cx, IconButton, Sortable, useUiLanguage } from "../../ui";
import type { ScriptGroup } from "./model";
import { groupName, problemText } from "./words";

/** The rules in the order they run. Moving and ticking here tries things out; only the order can be saved. */
export function DebuggerRules({ lists, groups, isOn, onSwitch, onMove, canSave, onSave, onEdit, onShow }: {
  lists: readonly ScriptGroup[];
  groups: readonly ScriptGroup[];
  isOn: (script: RegexScript, group: ScriptGroup) => boolean;
  onSwitch: (id: string, on: boolean) => void;
  onMove: (group: ScriptGroup, ids: string[]) => void;
  canSave: boolean;
  onSave: () => void;
  onEdit: (script: RegexScript) => void;
  onShow: (id: string) => void;
}) {
  const { t } = useUiLanguage();
  return (
    <section className="regex-debug-rules" aria-label={t("启用的规则", "Active Rules")}>
      <header className="regex-debug-head">
        <h3 className="section-title">{t("启用的规则", "Active Rules")}</h3>
        <Button size="small" disabled={!canSave} onClick={onSave}>{t("保存顺序", "Save Order")}</Button>
      </header>
      {!lists.length && <p className="regex-none">{t("没有正则规则", "No regex rules found")}</p>}
      {lists.map((group) => (
        <div key={group.id} className="regex-debug-group">
          <h4 className="regex-debug-name">
            {groupName(group, groups)}
            {!group.allowed && <span className="regex-problem">{t("未允许", "Not allowed")}</span>}
          </h4>
          <Sortable
            className="list regex-list"
            items={group.scripts}
            onMove={(ids) => onMove(group, ids)}
            render={(script, handle) => {
              const on = isOn(script, group);
              return (
                <div className={cx("row regex-rule", !on && "is-off")} data-rule={script.id}>
                  {handle}
                  <label className="regex-tick">
                    <input type="checkbox" className="checkbox" checked={on} onChange={(e) => onSwitch(script.id, e.target.checked)}
                      aria-label={t(`测试时运行「${script.scriptName}」`, `Run “${script.scriptName}” in the test`)} />
                  </label>
                  <button type="button" className="row-main" onClick={() => onShow(script.id)}>
                    <span className="row-text">
                      <span className="row-title">{script.scriptName}</span>
                      {script.findRegex
                        ? <code className="row-sub mono">{script.findRegex}</code>
                        : <span className="row-sub">{problemText("empty")}</span>}
                    </span>
                  </button>
                  <IconButton size="small" label={t("编辑规则", "Edit Rule")} onClick={() => onEdit(script)}><Pencil /></IconButton>
                </div>
              );
            }}
          />
        </div>
      ))}
    </section>
  );
}
