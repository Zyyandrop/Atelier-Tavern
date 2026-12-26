import { useEffect, useRef, useState } from "react";
import { regenerate, requestReply } from "../../state/generation";
import { editMessage } from "../../state/messages";
import { useBackLayer } from "../../state/navigation";
import { getState } from "../../state/store";
import type { ChatMessage } from "../../types/models";
import { Button, confirm, TextArea, useUiLanguage } from "../../ui";
import { useRoom } from "./room";

/** The text of a turn as a field, where the text stood. */
export function TurnEditor({ message, text }: { message: ChatMessage; text: string }) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const [draft, setDraft] = useState(text);
  const field = useRef<HTMLTextAreaElement>(null);
  const changed = draft !== text;

  useEffect(() => {
    // Without a jump: the field stands where the text was.
    field.current?.focus({ preventScroll: true });
  }, []);

  const leave = async () => {
    const yes = !changed || (await confirm({
      title: t("不保存改动？", "Leave without saving?"),
      confirm: t("不保存", "Don't save"), cancel: t("继续编辑", "Keep editing"),
    }));
    if (yes) room.edit(null);
  };
  useBackLayer(true, () => void leave());

  const save = async () => {
    if (changed) await editMessage(message.id, draft);
    room.edit(null);
  };

  // After a changed line of the player the answer no longer fits. A new version keeps the old one.
  const { messages } = getState();
  const next = messages[messages.findIndex((m) => m.id === message.id) + 1];
  const canAnswer = message.role === "user" && (!next || (next.role === "assistant" && next === messages.at(-1)));
  const saveAndAnswer = async () => {
    await save();
    await (next ? regenerate(next.id) : requestReply());
  };

  return (
    <div className="turn-editor">
      <TextArea
        ref={field}
        aria-label={t("编辑这一条", "Edit this message")}
        value={draft}
        onChange={setDraft}
        maxRows={400}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) void save();
        }}
      />
      <div className="turn-editor-foot">
        <Button size="small" onClick={() => void leave()}>{t("取消", "Cancel")}</Button>
        {canAnswer && (
          <Button size="small" disabled={!draft.trim()} onClick={() => void saveAndAnswer()}>
            {t("保存并重新回复", "Save and answer again")}
          </Button>
        )}
        <Button size="small" kind="primary" disabled={!draft.trim()} onClick={() => void save()}>{t("保存", "Save")}</Button>
      </div>
    </div>
  );
}
