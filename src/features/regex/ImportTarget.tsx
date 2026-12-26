/** Asks where imported scripts go. After SillyTavern's `regex/importTarget.html`. */
import { useEffect, useRef, useState } from "react";
import { Button, Choices, Sheet, useUiLanguage } from "../../ui";
import type { ScriptGroup } from "./model";
import { groupAbout, groupName } from "./words";

export function ImportTarget({ files, groups, onClose, onImport }: {
  files: readonly File[];
  groups: readonly ScriptGroup[];
  onClose: () => void;
  onImport: (target: ScriptGroup) => void;
}) {
  const { t } = useUiLanguage();
  const [id, setId] = useState("global");
  const open = files.length > 0;
  useEffect(() => {
    if (open) setId("global");
  }, [open]);
  // Stays readable while the window leaves.
  const names = useRef("");
  if (open) names.current = files.map((f) => f.name).join(t("、", ", "));
  const targets = groups.filter((g) => !g.sealed);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("导入到", "Import To")}
      size="small"
      footer={
        <>
          <Button onClick={onClose}>{t("取消", "Cancel")}</Button>
          <Button kind="primary" onClick={() => onImport(targets.find((g) => g.id === id) ?? groups[0])}>{t("导入", "Import")}</Button>
        </>
      }
    >
      <p className="sheet-text regex-files">{names.current}</p>
      <Choices
        label={t("导入到", "Import To")}
        value={id}
        onChange={setId}
        options={targets.map((g) => ({ value: g.id, label: groupName(g, groups), help: groupAbout(g) }))}
      />
    </Sheet>
  );
}
