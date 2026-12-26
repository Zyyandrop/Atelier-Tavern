import { useRef } from "react";
import { ArrowRightLeft, Compass, FileInput, MessageCirclePlus, PenLine, Plus, Users } from "lucide-react";
import { openDialog, openSection } from "../../state/navigation";
import { MenuButton, useUiLanguage } from "../../ui";
import { writeCard } from "./actions";
import { FilePicker } from "./FirstUse";
import { setList, type View } from "./view";

/** Everything new comes in here: a chat, a group, a card. */
export function AddMenu({ view }: { view: View }) {
  const { t } = useUiLanguage();
  const files = useRef<HTMLButtonElement>(null);
  return (
    <>
      <MenuButton
        label={t("添加", "Add")}
        className="library-add"
        icon={<Plus />}
        items={[
          view === "chats" && {
            label: t("新对话", "New chat"), help: t("挑一位角色", "Pick a character"), icon: <MessageCirclePlus />,
            onSelect: () => setList({ view: "cards" }),
          },
          { label: t("群聊", "Group chat"), help: t("几位角色一起", "Several characters together"), icon: <Users />, onSelect: () => openDialog("group") },
          { label: t("去工坊挑角色", "Workshop"), help: t("别人写好的", "Characters by others"), icon: <Compass />, separated: true, onSelect: () => openSection("discover") },
          { label: t("导入文件", "Import files"), help: t("角色卡、预设、正则、世界书", "Cards, presets, scripts, lorebooks"), icon: <FileInput />, onSelect: () => files.current?.click() },
          { label: t("从 FurryBar 搬过来", "From FurryBar"), help: t("粘贴原文", "Paste the text"), icon: <ArrowRightLeft />, onSelect: () => openDialog("migrate") },
          { label: t("自己写一位", "Write your own"), help: t("新的角色卡", "A new card"), icon: <PenLine />, onSelect: () => void writeCard() },
        ]}
      />
      <FilePicker ref={files} />
    </>
  );
}
