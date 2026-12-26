import { useRef, useState } from "react";
import { CheckCheck, FileOutput, FolderInput, Minus, ToggleLeft, ToggleRight, Trash2 } from "lucide-react";
import { Button, Menu, useUiLanguage } from "../../ui";
import { exportScripts, moveScripts, removeScripts, switchScripts } from "./actions";
import type { ScriptGroup } from "./model";
import { GROUP_ICONS, moveTargets } from "./ScriptRow";
import { groupName } from "./words";

/** What can be done to all chosen scripts at once. Stays in view while the list scrolls. */
export function BulkBar({ groups, picked, onPick, onDone }: {
  groups: readonly ScriptGroup[];
  picked: ReadonlySet<string>;
  onPick: (ids: ReadonlySet<string>) => void;
  onDone: () => void;
}) {
  const { t } = useUiLanguage();
  const [moving, setMoving] = useState(false);
  const moveButton = useRef<HTMLButtonElement>(null);
  const all = groups.flatMap((g) => g.scripts);
  const chosen = all.filter((s) => picked.has(s.id));
  const none = !chosen.length;
  const everything = all.length > 0 && chosen.length === all.length;
  const from = new Set(groups.filter((g) => g.scripts.some((s) => picked.has(s.id))).map((g) => g.id));

  return (
    <div className="regex-bulk">
      <div className="regex-bulk-head">
        <span className="regex-bulk-count" role="status">
          {none ? t("选择要一起处理的脚本", "Choose scripts") : t(`已选 ${chosen.length} 条`, `${chosen.length} selected`)}
        </span>
        <Button kind="plain" size="small" onClick={onDone}>{t("完成", "Done")}</Button>
      </div>
      <div className="regex-tools" role="toolbar" aria-label={t("批量编辑", "Bulk Edit")}>
        <Button kind="plain" className="regex-tool" icon={everything ? <Minus /> : <CheckCheck />} disabled={!all.length}
          onClick={() => onPick(new Set(everything ? [] : all.map((s) => s.id)))}>
          {everything ? t("全不选", "None") : t("全选", "All")}
        </Button>
        <Button kind="plain" className="regex-tool" icon={<ToggleRight />} disabled={!chosen.some((s) => s.disabled)}
          onClick={() => void switchScripts(chosen, true)}>
          {t("启用", "Enable")}
        </Button>
        <Button kind="plain" className="regex-tool" icon={<ToggleLeft />} disabled={!chosen.some((s) => !s.disabled)}
          onClick={() => void switchScripts(chosen, false)}>
          {t("禁用", "Disable")}
        </Button>
        <Button ref={moveButton} kind="plain" className="regex-tool" icon={<FolderInput />} disabled={none} onClick={() => setMoving(true)}>
          {t("移动", "Move")}
        </Button>
        <Button kind="plain" className="regex-tool" icon={<FileOutput />} disabled={none} onClick={() => void exportScripts(chosen)}>
          {t("导出", "Export")}
        </Button>
        <Button kind="plain" className="regex-tool" icon={<Trash2 />} disabled={none}
          onClick={() => void removeScripts(chosen).then((done) => done && onPick(new Set()))}>
          {t("删除", "Delete")}
        </Button>
        <Menu
          open={moving}
          onClose={() => setMoving(false)}
          anchor={moveButton}
          title={t("移动到", "Move to")}
          items={moveTargets(groups, from).map((target) => ({
            label: t(`移到${groupName(target, groups)}`, `Move to ${groupName(target, groups)}`),
            icon: GROUP_ICONS[target.type],
            onSelect: () => void moveScripts(chosen, target),
          }))}
        />
      </div>
    </div>
  );
}
