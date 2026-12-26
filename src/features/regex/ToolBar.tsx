import { useRef, useState } from "react";
import { Bug, FileInput, Globe, IdCard, ListChecks, Plus, SlidersHorizontal } from "lucide-react";
import { notify } from "../../state/store";
import { Button, FileButton, Menu, MenuButton, tr, useUiLanguage } from "../../ui";
import type { ScriptGroup } from "./model";

export function ToolBar({ groups, onCreate, onFiles, onBulk, onDebug }: {
  groups: readonly ScriptGroup[];
  onCreate: (group: ScriptGroup) => void;
  onFiles: (files: File[]) => void;
  onBulk: () => void;
  onDebug: () => void;
}) {
  const { t } = useUiLanguage();
  const [choosing, setChoosing] = useState(false);
  const scopedButton = useRef<HTMLButtonElement>(null);
  const cards = groups.filter((g) => g.type === "scoped" && !g.sealed);
  const preset = groups.find((g) => g.type === "preset");

  const createScoped = () => {
    if (cards.length > 1) setChoosing(true);
    else if (cards[0]) onCreate(cards[0]);
    else {
      notify(groups.some((g) => g.sealed)
        ? tr("这是作者保护卡，不能给它加脚本。", "This card is protected: no scripts can be added.")
        : tr("先打开一段对话，再给它的角色加脚本。", "Open a chat first to add scripts to its card."));
    }
  };

  return (
    <div className="regex-tools" role="toolbar" aria-label={t("正则工具", "Regex tools")}>
      <span className="regex-add only-2077">
        <MenuButton
          label={t("新建规则", "New rule")}
          icon={<><Plus /><span>{t("规则", "Rule")}</span></>}
          items={[
            { label: t("全局", "Global"), icon: <Globe />, onSelect: () => onCreate(groups[0]) },
            { label: t("预设", "Preset"), icon: <SlidersHorizontal />, disabled: !preset, onSelect: () => preset && onCreate(preset) },
            ...(cards.length > 1
              ? cards.map((group) => ({ label: t(`局部 · ${group.owner}`, `Scoped · ${group.owner}`), icon: <IdCard />, onSelect: () => onCreate(group) }))
              : [{ label: t("局部", "Scoped"), icon: <IdCard />, onSelect: createScoped }]),
          ]}
        />
      </span>
      <Button kind="plain" className="regex-tool regex-tool-new" icon={<Globe />} title={t("新建全局正则脚本", "New global regex script")}
        onClick={() => onCreate(groups[0])}>
        {t("+ 全局", "+ Global")}
      </Button>
      <Button kind="plain" className="regex-tool regex-tool-new" icon={<SlidersHorizontal />} title={t("新建预设正则脚本", "New preset regex script")}
        disabled={!preset} onClick={() => preset && onCreate(preset)}>
        {t("+ 预设", "+ Preset")}
      </Button>
      <Button ref={scopedButton} kind="plain" className="regex-tool regex-tool-new" icon={<IdCard />} title={t("新建局部正则脚本", "New scoped regex script")}
        onClick={createScoped}>
        {t("+ 局部", "+ Scoped")}
      </Button>
      <FileButton kind="plain" className="regex-tool" icon={<FileInput />} accept=".json" multiple onFiles={onFiles}>
        {t("导入", "Import")}
      </FileButton>
      <Button kind="plain" className="regex-tool" icon={<ListChecks />} onClick={onBulk}>
        {t("批量编辑", "Bulk Edit")}
      </Button>
      <Button kind="plain" className="regex-tool" icon={<Bug />} title={t("正则调试器", "Advanced Regex Debugger")} onClick={onDebug}>
        {t("调试器", "Debugger")}
      </Button>
      <Menu
        open={choosing}
        onClose={() => setChoosing(false)}
        anchor={scopedButton}
        title={t("给哪张卡加脚本", "New script for which card")}
        items={cards.map((group) => ({ label: group.owner, onSelect: () => onCreate(group) }))}
      />
    </div>
  );
}
