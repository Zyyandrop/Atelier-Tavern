/**
 * The regex tab: tools, regex presets and the three groups of scripts, in the
 * order and with the words of SillyTavern `regex/dropdown.html` (release
 * 591f1ebe), AGPL-3.0, © SillyTavern contributors.
 */
import { useState } from "react";
import { FileInput } from "lucide-react";
import { useFeature } from "../../modes/features";
import { useStore } from "../../state/store";
import type { RegexScript } from "../../types/models";
import { FileButton, useUiLanguage } from "../../ui";
import { importScripts } from "./actions";
import { BulkBar } from "./BulkBar";
import { Debugger } from "./Debugger";
import { Editor, type EditorTarget } from "./Editor";
import { GroupSection } from "./GroupSection";
import { ImportTarget } from "./ImportTarget";
import { blankScript, groupOf, selectGroups, type ScriptGroup } from "./model";
import { PresetBar } from "./PresetBar";
import { ScriptAbout } from "./ScriptAbout";
import { ToolBar } from "./ToolBar";
import { groupTitle } from "./words";

export function RegexTab() {
  const { t } = useUiLanguage();
  const groups = useStore(selectGroups);
  const canEdit = useFeature("bench.regexEditor");
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const [reading, setReading] = useState<RegexScript | null>(null);
  const [debugging, setDebugging] = useState(false);

  const bulk = canEdit ? picked : null;
  const create = (group: ScriptGroup) => setEditing({ script: blankScript(group), group, isNew: true });
  const edit = (script: RegexScript) => {
    const group = groupOf(groups, script);
    if (group) setEditing({ script, group, isNew: false });
  };
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const scoped = groups.filter((g) => g.type === "scoped");
  // In a group chat most cards have no scripts: they share one line.
  const without = scoped.length > 1 ? scoped.filter((g) => !g.count) : [];
  const shown = groups.filter((g) => !without.includes(g));

  return (
    <div className="regex">
      {bulk ? (
        <BulkBar groups={groups} picked={bulk} onPick={setPicked} onDone={() => setPicked(null)} />
      ) : canEdit ? (
        <ToolBar
          groups={groups}
          onCreate={create}
          onFiles={setFiles}
          onBulk={() => setPicked(new Set())}
          onDebug={() => setDebugging(true)}
        />
      ) : (
        <div className="regex-intro">
          <p className="field-help">
            {t("脚本按规则查找和替换文字，状态栏和排版多半靠它。", "Scripts find and replace text. Status panels and layouts mostly rely on them.")}
          </p>
          <FileButton size="small" accept=".json" multiple icon={<FileInput />} onFiles={setFiles}>
            {t("导入", "Import")}
          </FileButton>
        </div>
      )}
      {canEdit && !bulk && <PresetBar groups={groups} />}

      {shown.map((group, i) => (
        <GroupSection
          key={group.id}
          group={group}
          groups={groups}
          title={group.type === "scoped" && shown[i - 1]?.type === "scoped" ? undefined : groupTitle(group.type)}
          canEdit={canEdit}
          picked={bulk}
          onPick={toggle}
          onOpen={canEdit ? edit : setReading}
        />
      ))}
      {!scoped.length && (
        <section className="section regex-group">
          <h3 className="section-title">{groupTitle("scoped")}</h3>
          <p className="field-help">{t("打开一段对话，这里就列出那张角色卡的脚本。", "Open a chat to see the scripts of its card here.")}</p>
        </section>
      )}
      {without.length > 0 && (
        <p className="field-help regex-without">
          {t(`没有局部脚本：${without.map((g) => g.owner).join("、")}`, `No scoped scripts: ${without.map((g) => g.owner).join(", ")}`)}
        </p>
      )}

      <ImportTarget
        files={files}
        groups={groups}
        onClose={() => setFiles([])}
        onImport={(target) => {
          void importScripts(files, target);
          setFiles([]);
        }}
      />
      <ScriptAbout script={reading} groups={groups} onClose={() => setReading(null)} onEdit={edit} />
      {canEdit && <Debugger open={debugging} onClose={() => setDebugging(false)} groups={groups} onEdit={edit} />}
      <Editor target={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
