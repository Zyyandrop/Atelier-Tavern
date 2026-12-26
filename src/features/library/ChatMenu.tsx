import { useRef } from "react";
import { Contact, Download, PenLine, RotateCcw, Trash2 } from "lucide-react";
import { useFeature } from "../../modes/features";
import { exportChat } from "../../state/export-chat";
import { selectCardMap } from "../../state/selectors";
import { useStore } from "../../state/store";
import { Menu, useUiLanguage } from "../../ui";
import { beginAgain, removeChat, renameChat } from "./actions";
import { setList, useLast, useList } from "./view";

/** What can be done with a chat. There is one menu for the whole list. */
export function ChatMenu() {
  const { t } = useUiLanguage();
  const asked = useList("menu");
  const chat = useLast(useStore((s) => s.sessions.find((row) => row.id === asked?.chatId)));
  const card = useStore((s) => (chat ? selectCardMap(s).get(chat.cardId) : undefined));
  const mayExport = useFeature("chat.export");
  const anchor = useRef<HTMLElement | null>(null);
  if (asked) anchor.current = asked.anchor;
  if (!chat) return null;
  return (
    <Menu
      open={asked !== undefined}
      onClose={() => setList({ menu: undefined })}
      anchor={anchor}
      title={chat.title}
      items={[
        { label: t("改名", "Rename"), icon: <PenLine />, onSelect: () => void renameChat(chat) },
        card && {
          label: t("从头再来一局", "Start over in a new chat"),
          help: t("这一段会留着", "This one stays"),
          icon: <RotateCcw />,
          onSelect: () => void beginAgain(chat),
        },
        card && !chat.isGroup && {
          label: t(`看看${card.name}`, `About ${card.name}`),
          icon: <Contact />,
          onSelect: () => setList({ cardId: card.id }),
        },
        mayExport && {
          label: t("导出成文档", "Export as a document"),
          icon: <Download />,
          onSelect: () => void exportChat(chat.id),
        },
        {
          label: t("删除", "Delete"), icon: <Trash2 />, danger: true, separated: true,
          onSelect: () => void removeChat(chat),
        },
      ]}
    />
  );
}
