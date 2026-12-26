import { useState } from "react";
import { Bookmark, Ellipsis, GitBranch, Trash2 } from "lucide-react";
import { branchFromCheckpoint, deleteCheckpoint, loadCheckpoint, saveCheckpoint } from "../../../state/sessions";
import { selectSession } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { ChatCheckpoint } from "../../../types/models";
import { Button, confirm, confirmDelete, Empty, List, MenuButton, Row, Sheet, TextInput, useUiLanguage } from "../../../ui";
import { dateTime, selectWriting } from "../room";

const NONE: ChatCheckpoint[] = [];

/** Moments of this chat one can go back to. */
export function SavesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const saves = useStore((s) => selectSession(s)?.checkpoints ?? NONE);
  const count = useStore((s) => s.messages.length);
  const busy = useStore(selectWriting);
  const [name, setName] = useState("");

  const save = () => {
    void saveCheckpoint(name);
    setName("");
  };
  const load = async (at: ChatCheckpoint) => {
    const yes = await confirm({
      title: t(`回到「${at.name}」？`, `Go back to “${at.name}”?`),
      text: t(`现在的 ${count} 条会换成存档时的 ${at.messageCount} 条，之后写的会消失。两边都想留，就用「另开一条分支」。`,
        `The ${count} messages of now are replaced by the ${at.messageCount} of the save. What came later is lost. To keep both, open it as a branch.`),
      confirm: t("回到这里", "Go back"), danger: true,
    });
    if (!yes) return;
    onClose();
    await loadCheckpoint(at.id);
  };
  const remove = async (at: ChatCheckpoint) => {
    if (await confirmDelete(t(`删除存档「${at.name}」？`, `Delete “${at.name}”?`), t("对话本身不受影响。", "The chat itself stays as it is."))) {
      await deleteCheckpoint(at.id);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("存档", "Saves")}>
      <form
        className="save-new"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <TextInput value={name} onChange={setName} maxLength={40} aria-label={t("存档的名字", "Name of the save")}
          placeholder={t(`存档 ${saves.length + 1}`, `Save ${saves.length + 1}`)} />
        <Button type="submit" kind="primary" disabled={!count || busy}>{t("存在这里", "Save here")}</Button>
      </form>
      {saves.length ? (
        <List label={t("存档", "Saves")}>
          {saves.map((at) => (
            <Row
              key={at.id}
              title={at.name}
              meta={dateTime(at.createdAt)}
              text={at.previewText || t(`${at.messageCount} 条消息`, `${at.messageCount} messages`)}
              disabled={busy}
              onClick={() => void load(at)}
              end={
                <MenuButton
                  size="small" label={at.name} icon={<Ellipsis />}
                  items={[
                    { label: t("回到这里", "Go back to it"), icon: <Bookmark />, disabled: busy, onSelect: () => void load(at) },
                    {
                      label: t("另开一条分支", "Open as a branch"), help: t("现在的进度不变", "Leaves this chat as it is"),
                      icon: <GitBranch />, disabled: busy,
                      onSelect: () => {
                        onClose();
                        void branchFromCheckpoint(at.id);
                      },
                    },
                    { label: t("删除", "Delete"), icon: <Trash2 />, danger: true, separated: true, onSelect: () => void remove(at) },
                  ]}
                />
              }
            />
          ))}
        </List>
      ) : (
        <Empty icon={<Bookmark />} title={t("还没有存档", "No saves yet")}
          text={t("在重要的选择之前存一下，之后可以回来走另一条路。", "Save before a choice that matters. You can come back and take the other way.")} />
      )}
    </Sheet>
  );
}
