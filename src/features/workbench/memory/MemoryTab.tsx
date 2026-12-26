import { useMemo, useState } from "react";
import { BookOpenText, Plus } from "lucide-react";
import { normalizeSessionMemory } from "../../../engine/memory-engine";
import { useFeature } from "../../../modes/features";
import { selectSession, selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { Button, Empty, Note, useUiLanguage } from "../../../ui";
import { changeMemory } from "../parts/save";
import { Archive } from "./Archive";
import { FactList, FactStory } from "./Facts";
import { MemorySettings } from "./MemorySettings";
import { ChapterList, Story } from "./Timeline";

export function MemoryTab() {
  const { t } = useUiLanguage();
  const session = useStore(selectSession);
  const { memoryAutoArchiveSteps } = useStore(selectSettings);
  const canEdit = useFeature("bench.memoryEdit");
  const memory = useMemo(
    () => normalizeSessionMemory(session?.memory, memoryAutoArchiveSteps),
    [session?.memory, memoryAutoArchiveSteps]
  );
  const [adding, setAdding] = useState(false);
  if (!session) return null;

  const off = !memory.enabled && (
    <Note
      tone="warn"
      action={
        <Button size="small" onClick={() => void changeMemory(session.id, () => ({ enabled: true }))}>
          {t("打开", "Turn on")}
        </Button>
      }
    >
      {canEdit
        ? t("记忆关着。这里的内容都不发送，聊天按原文整段发送。", "Memory is off. Nothing here is sent; the whole chat is sent as it is.")
        : t("记忆关着，角色现在看不到这里写的事。", "Memory is off: the character can't see what is written here.")}
    </Note>
  );

  if (!canEdit) {
    const nothing =
      !memory.chapters.length && !memory.shortTermSteps?.length && !memory.anchors.some((a) => !a.resolved);
    return (
      <>
        {off}
        {nothing ? (
          <Empty
            icon={<BookOpenText />}
            title={t("故事才刚刚开始", "The story has just begun")}
            text={t("聊得再久一些，发生过的事和不能忘的细节会自己记到这里。", "As you play on, what happened and what must not be forgotten is noted here by itself.")}
          />
        ) : (
          <>
            <Story memory={memory} />
            <FactStory memory={memory} />
          </>
        )}
      </>
    );
  }

  const nothing = !memory.chapters.length && !memory.shortTermSteps?.length && !memory.anchors.length;
  return (
    <>
      {off}
      <Archive session={session} memory={memory} quiet={nothing} />
      {nothing && !adding ? (
        <Empty
          icon={<BookOpenText />}
          title={t("还没有要记的事", "Nothing to remember yet")}
          text={t("聊得久了，经过和细节会自己记到这里；现在就不能忘的，可以先记一条。", "As you play on, events and details are noted here by themselves. What must not be forgotten now, you can add.")}
        >
          <Button icon={<Plus />} onClick={() => setAdding(true)}>{t("记一条", "Add")}</Button>
        </Empty>
      ) : (
        <>
          <ChapterList sessionId={session.id} memory={memory} />
          <FactList sessionId={session.id} memory={memory} adding={adding} setAdding={setAdding} />
        </>
      )}
      <MemorySettings sessionId={session.id} memory={memory} />
    </>
  );
}
