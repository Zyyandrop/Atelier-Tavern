import {
  BookOpen, Bookmark, Bot, ChevronDown, ChevronLeft, Download, Ellipsis, Image, Lock, PanelRight, Receipt, Repeat2,
  Search as SearchIcon, Trash2, UserRound, Users,
} from "lucide-react";
import { isSealedCard } from "../../engine/card-crypto";
import { cardLine } from "../../engine/card-text";
import { getArchiveCandidateMessages, normalizeSessionMemory } from "../../engine/memory-utils";
import { detectProviderTemplate } from "../../engine/provider-catalog";
import { useFeature } from "../../modes/features";
import { closeDetail, closeWorkbench, openDialog, openSettings, openWorkbench, WIDE } from "../../state/navigation";
import { selectApiPreset, selectCard, selectPersona, selectSession, selectSettings, selectStoryline } from "../../state/selectors";
import { deleteSession, restartSession } from "../../state/sessions";
import { derive, useStore } from "../../state/store";
import type { ChatSession } from "../../types/models";
import { Avatar, Button, confirm, confirmDelete, IconButton, MenuButton, tr, useMedia, useUiLanguage } from "../../ui";
import { exportChat } from "./export";
import { costsOf, selectMoney, selectWriting, useRoom } from "./room";

const modelName = (model: string) => model.split("/").at(-1) ?? model;
export const selectModelLabel = derive([selectApiPreset], (preset) =>
  preset
    ? detectProviderTemplate(preset)?.models.find((m) => m.id === preset.model)?.shortLabel || preset.shortLabel || modelName(preset.model)
    : ""
);

/** Older messages wait to be archived, and nobody does it by itself. */
const selectMemoryWaits = derive([selectSession, (s) => s.messages, selectSettings], (session, messages, set) => {
  if (!session?.memory || session.memory.autoArchive || set.memoryAutoArchiveSteps > 0) return false;
  const memory = normalizeSessionMemory(session.memory);
  return getArchiveCandidateMessages(messages, memory).length >= memory.batchSize;
});

const selectCosts = derive([(s) => s.messages, selectSettings], (messages, set) => costsOf(messages, set.modelPriceTable));

async function askRestart(session: ChatSession): Promise<void> {
  const yes = await confirm({
    title: tr("从头再来一局？", "Start over?"),
    text: tr("会用同一张卡新开一段对话。现在这段不会动，还在列表里。", "Opens a new chat with the same card. This one stays in the list."),
    confirm: tr("新开一局", "Start over"),
  });
  if (yes && session) await restartSession();
}

async function askDelete(session: ChatSession, count: number): Promise<void> {
  const saves = session.checkpoints?.length ?? 0;
  const yes = await confirmDelete(
    tr("删除整段对话？", "Delete this chat?"),
    tr(`「${session.title}」的 ${count} 条消息${saves ? `和 ${saves} 个存档` : ""}会一起删掉，不能恢复。`,
      `${count} messages${saves ? ` and ${saves} saves` : ""} of “${session.title}” are deleted. This can't be undone.`)
  );
  if (yes) await deleteSession(session.id);
}

function RoomMenu({ onSearch, wide }: { onSearch: () => void; wide: boolean }) {
  const { t } = useUiLanguage();
  const room = useRoom();
  const session = useStore(selectSession)!;
  const card = useStore(selectCard);
  const count = useStore((s) => s.messages.length);
  const persona = useStore(selectPersona);
  const model = useStore(selectModelLabel);
  const costs = useStore(selectCosts);
  const money = useStore(selectMoney);
  const busy = useStore(selectWriting);
  const [searches, saves, showsCosts, exports, pictures] = [
    useFeature("chat.search"), useFeature("chat.checkpoints"), useFeature("chat.costs"), useFeature("chat.export"), useFeature("chat.background"),
  ];
  const saved = session.checkpoints?.length ?? 0;
  return (
    <MenuButton
      label={t("更多", "More")}
      icon={<Ellipsis />}
      items={[
        !wide && { label: t("模型", "Model"), help: model || t("还没有选", "None yet"), icon: <Bot />, reading: true, onSelect: () => openDialog("models") },
        { label: t("我的身份", "Who I am"), help: persona?.name, icon: <UserRound />, reading: true, onSelect: () => openWorkbench("persona") },
        searches && { label: t("搜索", "Search"), icon: <SearchIcon />, separated: true, onSelect: onSearch },
        saves && {
          label: t("存档", "Saves"), icon: <Bookmark />, reading: true,
          help: saved ? t(`${saved} 个`, String(saved)) : undefined, onSelect: () => room.open({ name: "saves" }),
        },
        showsCosts && {
          label: t("费用", "Costs"), icon: <Receipt />, reading: true,
          help: costs.turns ? money(costs.totalCostUsd, costs.hasEstimated) : undefined, onSelect: () => room.open({ name: "costs" }),
        },
        exports && { label: t("导出这段对话", "Export this chat"), icon: <Download />, onSelect: () => void exportChat() },
        pictures && { label: t("背景图", "Background"), icon: <Image />, separated: true, onSelect: () => room.open({ name: "picture" }) },
        { label: t("字体和字号", "Font and size"), icon: <BookOpen />, separated: !pictures, onSelect: () => void openSettings("reading") },
        card && { label: t("新开一局", "Start over"), icon: <Repeat2 />, disabled: busy, separated: true, onSelect: () => void askRestart(session) },
        { label: t("删除这段对话", "Delete this chat"), icon: <Trash2 />, danger: true, disabled: busy, onSelect: () => void askDelete(session, count) },
      ]}
    />
  );
}

export function RoomHead({ onSearch }: { onSearch: () => void }) {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  const session = useStore(selectSession)!;
  const card = useStore(selectCard);
  const storyline = useStore(selectStoryline);
  const model = useStore(selectModelLabel);
  const benchOpen = useStore((s) => s.workbenchOpen);
  const memoryWaits = useStore(selectMemoryWaits);
  const searches = useFeature("chat.search");
  const [people, worlds] = [session.memberCardIds?.length ?? 0, session.worldCardIds?.length ?? 0];
  const branch = session.forkedFromSessionId ? session.branchLabel : undefined;
  const line = session.isGroup
    ? [t(`${people} 个角色`, `${people} characters`), worlds > 0 && t(`${worlds} 个世界`, `${worlds} worlds`), branch]
    : [storyline?.title, branch];
  const below = line.filter(Boolean).join(" · ") || (wide ? card && cardLine(card, t("你", "you")) : model);

  return (
    <header className="room-head page-bar">
      {!wide && <IconButton className="room-back" label={t("回到列表", "Back to the list")} onClick={closeDetail}><ChevronLeft /></IconButton>}
      {session.isGroup
        ? <span className="avatar room-face" aria-hidden><Users /></span>
        : <Avatar className="room-face" card={card} name={card?.name ?? session.title} size={36} />}
      <div className="room-title">
        <h1>
          <span>{session.isGroup ? session.title : (card?.name ?? session.title)}</span>
          {!session.isGroup && isSealedCard(card) && <Lock role="img" aria-label={t("作者保护卡", "Protected by its author")} />}
        </h1>
        {below && <p>{below}</p>}
      </div>
      <div className="room-actions">
        {wide && (
          <Button kind="plain" className="room-model" onClick={() => openDialog("models")} title={t("换模型", "Change the model")}>
            {model || t("选模型", "Choose a model")}<ChevronDown aria-hidden />
          </Button>
        )}
        {wide && searches && <IconButton label={t("搜索", "Search")} onClick={onSearch}><SearchIcon /></IconButton>}
        <IconButton
          label={memoryWaits ? t("工作台，有旧剧情等着归档", "Workbench, older parts wait to be archived") : t("工作台", "Workbench")}
          pressed={benchOpen} className={memoryWaits ? "has-news" : undefined}
          onClick={() => (benchOpen ? void closeWorkbench() : openWorkbench(memoryWaits ? "memory" : undefined))}
        >
          <PanelRight />
        </IconButton>
        <RoomMenu onSearch={onSearch} wide={wide} />
      </div>
    </header>
  );
}
