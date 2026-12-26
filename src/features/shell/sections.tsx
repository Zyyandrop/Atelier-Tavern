import { Compass, MessagesSquare, PenLine, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import type { Section } from "../../state/store";
import { tr } from "../../ui";

export const SECTION_LIST: ReadonlyArray<{ id: Section; name: () => string; word: () => string; icon: ReactNode }> = [
  { id: "chat", name: () => tr("对话", "Chats"), word: () => tr("CHATS", "对话"), icon: <MessagesSquare /> },
  { id: "discover", name: () => tr("工坊", "Workshop"), word: () => tr("ARCHIVE", "工坊"), icon: <Compass /> },
  { id: "studio", name: () => tr("创作", "Studio"), word: () => tr("DOSSIER", "创作"), icon: <PenLine /> },
  { id: "settings", name: () => tr("设置", "Settings"), word: () => tr("PROGRAM", "设置"), icon: <SlidersHorizontal /> },
];
