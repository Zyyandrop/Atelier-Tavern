import { useMemo, useState } from "react";
import { FileDown } from "lucide-react";
import { parseBulkLorebookText } from "../../engine/lorebook-import";
import { saveLorebooks } from "../../state/data";
import { notify } from "../../state/store";
import { Button, Field, FileButton, Sheet, TextArea, useFieldId, useUiLanguage } from "../../ui";
import { enqueue } from "./edits";

/** Many entries at once, from a text or a file. Shows what it understood before anything is added. */
export function PasteLore({ cardId, open, onClose }: { cardId: string; open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const id = useFieldId();
  const [text, setText] = useState("");
  const found = useMemo(() => parseBulkLorebookText(text, cardId).filter((e) => e.content), [text, cardId]);

  const add = async () => {
    await enqueue(() => saveLorebooks(found));
    notify(t(`加了 ${found.length} 条世界书。`, `Added ${found.length} lorebook entries.`));
    setText("");
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("粘贴很多条", "Paste many entries")}
      footer={
        <>
          <FileButton icon={<FileDown />} accept=".json,.txt,.md" onFiles={([file]) => void file.text().then(setText)}>{t("读文件", "From a file")}</FileButton>
          <Button kind="primary" disabled={!found.length} onClick={() => void add()}>
            {found.length ? t(`加入 ${found.length} 条`, `Add ${found.length}`) : t("加入", "Add")}
          </Button>
        </>
      }
    >
      <Field
        label={t("一行一条，或者整个世界书文件", "One entry per line, or a whole lorebook file")}
        htmlFor={id}
        error={text.trim() && !found.length ? t("没有认出条目。试试「触发词 > 内容」，一行一条。", "No entries found in this. Try “trigger words > content”, one per line.") : undefined}
        help={found.length
          ? t(`认出 ${found.length} 条：`, `Found ${found.length}: `) + found.slice(0, 8).map((e) => e.title).join(t("、", ", ")) + (found.length > 8 ? "…" : "")
          : t("也认得用 ## 标题分段的文字，和 SillyTavern 的 JSON。", "Texts divided by ## headings and SillyTavern's JSON are understood, too.")}
      >
        <TextArea
          id={id} rows={9} maxRows={16} value={text} onChange={setText}
          placeholder={t(
            "雾灯号，末班船 > 三十年前没有回来的渡船。\n老狼 > 守灯人，镇上出了事都找他。",
            "Foglight, last boat > The ferry that did not come back thirty years ago.\nold wolf > Keeps the light. Everyone in town asks him."
          )}
        />
      </Field>
    </Sheet>
  );
}
