import { saveFileOnDevice } from "../../engine/platform-http";
import { activeText, selectCard, selectPersona, selectSession } from "../../state/selectors";
import { errorText, getState, notify } from "../../state/store";
import { tr } from "../../ui";

/** The open chat as a Markdown file, with the versions that are shown. */
export async function exportChat(): Promise<void> {
  const now = getState();
  const session = selectSession(now);
  if (!session) return;
  const card = selectCard(now);
  const player = selectPersona(now)?.name || tr("我", "Me");
  const title = session.title || card?.name || tr("对话", "Chat");
  const text = [
    `# ${title}`,
    ...now.messages.map((m) => {
      const name = m.role === "user" ? m.speakerName || player : m.speakerName || card?.name || "";
      const mark = m.excludedFromContext ? tr("（不发给模型）", " (kept from the model)") : "";
      return `### #${m.seq + 1} ${name}${mark}\n\n${activeText(m)}`;
    }),
  ].join("\n\n");
  const name = `${title.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 48)}.md`;
  try {
    const { savedPath } = await saveFileOnDevice(new Blob([text + "\n"], { type: "text/markdown;charset=utf-8" }), name);
    notify(tr(`已导出 ${savedPath}`, `Exported ${savedPath}`));
  } catch (err) {
    notify(tr(`没能导出：${errorText(err)}`, `Could not export: ${errorText(err)}`));
  }
}
