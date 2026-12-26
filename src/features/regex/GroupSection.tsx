import { Lock } from "lucide-react";
import { allowRegexOwners } from "../../state/data";
import type { RegexScript } from "../../types/models";
import { cx, Sortable, useUiLanguage } from "../../ui";
import { sortGroup } from "./actions";
import type { ScriptGroup } from "./model";
import { ScriptRow } from "./ScriptRow";
import { Toggle } from "./Toggle";
import { groupAbout, groupTitle } from "./words";

export function GroupSection({ group, groups, title, canEdit, picked, onPick, onOpen }: {
  group: ScriptGroup;
  groups: readonly ScriptGroup[];
  /** Not for the second and later cards of a group chat */
  title?: string;
  canEdit: boolean;
  /** The chosen scripts, while several are edited at once */
  picked: ReadonlySet<string> | null;
  onPick: (id: string) => void;
  onOpen: (script: RegexScript) => void;
}) {
  const { t } = useUiLanguage();
  const { scripts, allowed, sealed, count, type } = group;
  const row = (script: RegexScript, handle?: React.ReactNode) => (
    <ScriptRow
      key={script.id}
      script={script}
      group={group}
      groups={groups}
      handle={handle}
      canEdit={canEdit}
      picked={picked?.has(script.id)}
      onPick={picked ? () => onPick(script.id) : undefined}
      onOpen={() => onOpen(script)}
    />
  );

  return (
    <section
      className={cx("section regex-group", !allowed && count > 0 && "is-stopped", !title && "is-further")}
      data-group={group.type}
      data-owner={group.id}
      aria-label={title ?? `${groupTitle(type)} ${group.owner}`}
    >
      <header className="section-head">
        <div>
          {title && <h3 className="section-title">{title}</h3>}
          <p className="field-help">{groupAbout(group)}</p>
          {!allowed && count > 0 && (
            <p className="field-help regex-stopped">{t("没有允许，这一组都不运行。", "Not allowed: none of these run.")}</p>
          )}
        </div>
        {type !== "global" && count > 0 && (
          <Toggle
            label={type === "preset"
              ? t("允许使用预设正则", "Allow using preset regex")
              : t(`允许使用「${group.owner}」的局部正则`, `Allow using the scoped regex of ${group.owner}`)}
            checked={allowed}
            onChange={(allow) => void allowRegexOwners([group.id], allow)}
          />
        )}
      </header>
      {sealed ? (
        <p className="regex-sealed">
          <Lock aria-hidden />
          <span>
            {count
              ? t(`作者加密了这张卡的 ${count} 条脚本：可以运行，但不能查看和修改。`, `The author sealed this card's ${count} scripts: they run, but can't be seen or changed.`)
              : t("这是作者保护卡，没有脚本，也不能加。", "A protected card without scripts. None can be added.")}
          </span>
        </p>
      ) : !scripts.length ? (
        <p className="regex-none">{t("没有脚本", "No scripts found")}</p>
      ) : canEdit && !picked ? (
        <Sortable
          className="list regex-list"
          items={scripts}
          onMove={(ids) => void sortGroup(group, ids)}
          render={(script, handle) => row(script, handle)}
        />
      ) : (
        <div className="list regex-list" role="list">{scripts.map((script) => row(script))}</div>
      )}
    </section>
  );
}
