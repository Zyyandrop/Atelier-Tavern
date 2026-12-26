import { db } from "../db/database";
import { saveFileOnDevice } from "../engine/platform-http";
import { tr } from "../ui/language";
import { loadMessages } from "./data";
import { activeText, selectCardMap } from "./selectors";
import { errorText, getState, notify } from "./store";

/** Writes any chat, open or not, to a Markdown file. */
export async function exportChat(sessionId: string): Promise<void> {
  try {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new Error(tr("找不到这段对话", "This chat is gone"));
    const { personas } = getState();
    const player = personas.find((p) => p.id === session.personaId)?.name || tr("我", "Me");
    const cardName = selectCardMap(getState()).get(session.cardId)?.name || session.title;
    const messages = await loadMessages(sessionId);
    const parts = messages.map((m) => {
      const name = m.role === "user" ? player : m.speakerName || cardName;
      const ignored = m.excludedFromContext ? tr("（已忽略上下文）", " (left out of the context)") : "";
      return `### #${m.seq + 1} ${name}${ignored}\n\n${activeText(m)}\n`;
    });
    const title = session.title || cardName || "chat";
    const filename = `${title.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 48)}.md`;
    const text = [`# ${title}`, "", ...parts].join("\n");
    const { savedPath } = await saveFileOnDevice(new Blob([text], { type: "text/markdown;charset=utf-8" }), filename);
    notify(tr(`已导出 ${savedPath}`, `Exported ${savedPath}`));
  } catch (err) {
    notify(tr(`导出失败：${errorText(err)}`, `Export failed: ${errorText(err)}`));
  }
}
