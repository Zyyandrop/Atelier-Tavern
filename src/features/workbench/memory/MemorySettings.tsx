import { openDialog } from "../../../state/navigation";
import { selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import type { SessionMemoryState } from "../../../types/models";
import { Button, Disclosure, Field, Note, Segmented, Switch, useUiLanguage } from "../../../ui";
import { changeMemory } from "../parts/save";

/** A few sensible numbers, and the one in use if it is another. */
const withCurrent = (choices: number[], current: number) =>
  [...new Set([...choices, current])].sort((a, b) => a - b).map((value) => ({ value, label: String(value) }));

export function MemorySettings({ sessionId, memory }: { sessionId: string; memory: SessionMemoryState }) {
  const { t } = useUiLanguage();
  const { memoryAutoArchiveSteps: steps } = useStore(selectSettings);
  const save = (patch: Partial<SessionMemoryState>) => void changeMemory(sessionId, () => patch);
  return (
    <Disclosure className="bench-settings" title={t("这段对话怎么记", "How this chat is remembered")}>
      <Switch
        checked={memory.enabled}
        onChange={(enabled) => save({ enabled })}
        label={t("使用记忆", "Use memory")}
        help={t("早的部分发章节和细节，不发原文。关掉不会删除任何东西。", "Chapters and details are sent in place of older messages. Turning it off deletes nothing.")}
      />
      <Switch
        checked={memory.autoArchive}
        disabled={!memory.enabled}
        onChange={(autoArchive) => save({ autoArchive })}
        label={t("自动归档", "Archive by itself")}
        help={t(`有 ${memory.batchSize} 条在等时，回复后在后台归档。`, `After a reply, once ${memory.batchSize} messages are waiting.`)}
      />
      {memory.enabled && !memory.autoArchive && steps > 0 && (
        <Note action={<Button size="small" onClick={() => openDialog("models")}>{t("去看", "Open")}</Button>}>
          {t(`模型设置里还开着「每 ${steps} 条归档」，所以仍会自动归档。`, `The model settings still say “archive every ${steps}”, so it goes on by itself.`)}
        </Note>
      )}
      <Field label={t("最近多少条按原文发送", "Messages sent word for word")}>
        <Segmented
          label={t("最近多少条按原文发送", "Messages sent word for word")}
          value={memory.keepRecentCount}
          options={withCurrent([8, 12, 16, 20], memory.keepRecentCount)}
          onChange={(keepRecentCount) => save({ keepRecentCount })}
        />
      </Field>
      <Field label={t("多少条收成一章", "Messages in one chapter")}>
        <Segmented
          label={t("多少条收成一章", "Messages in one chapter")}
          value={memory.batchSize}
          options={withCurrent([6, 10, 14], memory.batchSize)}
          onChange={(batchSize) => save({ batchSize })}
        />
      </Field>
    </Disclosure>
  );
}
