import type { ChatSession, LorebookEntry, TriggeredLorebookHit } from "../../../types/models";
import { tr } from "../../../ui";

/** Whether an entry goes with the next message, and why. `hits` is null while that is not known. */
export function entryState(
  entry: LorebookEntry,
  hits: ReadonlyMap<string, TriggeredLorebookHit> | null,
  session: ChatSession | null
): { sent: boolean; text: string } {
  const no = (text: string) => ({ sent: false, text });
  if (!entry.enabled) return no(tr("关着，不发送。", "Off, not sent."));
  if (!entry.content.trim()) return no(tr("还没有内容，不发送。", "Empty, not sent."));
  if (entry.mode === "constant") return { sent: true, text: tr("常驻，每条消息都带上。", "Always on: goes with every message.") };
  if (!entry.keys.some((key) => key.trim())) {
    return no(tr("没有触发词，永远不会带上。", "It has no keywords, so it is never sent."));
  }
  if (!hits) return no("");
  const hit = hits.get(entry.id);
  if (hit?.reason === "sticky") {
    const left = session?.lorebookState?.stickyRemaining?.[entry.id] ?? 1;
    return { sent: true, text: tr(`之前触发过，还会带 ${left} 轮。`, `Triggered before, stays for ${left} more replies.`) };
  }
  if (hit) return { sent: true, text: tr(`聊到了「${hit.matchedKey}」，这一轮会带上。`, `“${hit.matchedKey}” came up, so it is sent now.`) };
  const resting = session?.lorebookState?.cooldownRemaining?.[entry.id];
  if (resting) return no(tr(`刚带过，再歇 ${resting} 轮。`, `Sent lately, rests for ${resting} more replies.`));
  return no(tr(`最近 ${entry.scanDepth} 条里没有聊到，这一轮不带。`, `Not mentioned in the last ${entry.scanDepth} messages, so not sent now.`));
}

/** The short line under a title in the list. */
export const entryLine = (entry: LorebookEntry): string => {
  if (!entry.content.trim()) return tr("还没有内容", "Empty");
  if (entry.mode === "constant") return tr("常驻", "Always on");
  const keys = entry.keys.filter((key) => key.trim()).join(tr("、", ", "));
  return keys ? tr(`聊到 ${keys}`, `When ${keys} comes up`) : tr("没有触发词", "No keywords");
};
