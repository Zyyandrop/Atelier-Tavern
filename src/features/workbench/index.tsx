import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { isShown, useMode, type Feature } from "../../modes/features";
import { closeWorkbench, openWorkbench, WIDE } from "../../state/navigation";
import { selectSession } from "../../state/selectors";
import { useStore, type WorkbenchTab } from "../../state/store";
import type { UiMode } from "../../types/models";
import { IconButton, TabPanel, Tabs, tr, useMedia, useUiLanguage } from "../../ui";
import { RegexTab } from "../regex";
import { CardTab } from "./card/CardTab";
import { ContextTab } from "./context/ContextTab";
import { LoreTab } from "./lore/LoreTab";
import { MemoryTab } from "./memory/MemoryTab";
import { BenchScroll } from "./parts/Page";
import { PersonaTab } from "./persona/PersonaTab";
import { PromptTab } from "./prompt/PromptTab";
import "./workbench.css";

/** From the story to the machinery behind it, so that a higher mode only adds at the end. */
const TABS: ReadonlyArray<{
  id: WorkbenchTab;
  feature?: Feature;
  name: (mode: UiMode) => string;
  Panel: () => ReactNode;
}> = [
  { id: "card", feature: "bench.card", name: () => tr("角色", "Card"), Panel: CardTab },
  {
    id: "memory",
    name: (mode) => (mode === "simple" ? tr("故事", "Story") : tr("记忆", "Memory")),
    Panel: MemoryTab,
  },
  {
    id: "persona",
    name: (mode) => (mode === "simple" ? tr("我", "Me") : tr("身份", "Persona")),
    Panel: PersonaTab,
  },
  { id: "lorebook", feature: "bench.lorebook", name: () => tr("世界书", "Lore"), Panel: LoreTab },
  { id: "regex", feature: "bench.regex", name: () => tr("正则", "Scripts"), Panel: RegexTab },
  { id: "prompt", feature: "bench.preset", name: () => tr("提示词", "Prompt"), Panel: PromptTab },
  { id: "context", feature: "bench.context", name: () => tr("上下文", "Context"), Panel: ContextTab },
];

/** What a player looks up and changes about the open chat: a column beside it, or a page on a phone. */
export function Workbench() {
  const { t } = useUiLanguage();
  const mode = useMode();
  const asked = useStore((s) => s.workbenchTab);
  const session = useStore(selectSession);
  const wide = useMedia(WIDE);
  const body = useRef<HTMLDivElement>(null);

  const tabs = TABS.filter((tab) => !tab.feature || isShown(tab.feature, mode));
  // The tab asked for may belong to a higher mode.
  const { id, Panel } = tabs.find((tab) => tab.id === asked) ?? tabs[0];
  const place = `${session?.id}-${id}`;
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [place]);

  return (
    <>
      <header className="bench-head">
        {!wide && <IconButton label={t("回到对话", "Back to the chat")} onClick={closeWorkbench}><ArrowLeft /></IconButton>}
        <h2 className="bench-title">
          {mode === "simple" ? t("这段故事", "This story") : t("工作台", "Workbench")}
        </h2>
        {session && <p className="bench-chat">{session.title}</p>}
        {wide && <IconButton label={t("关闭", "Close")} onClick={closeWorkbench}><X /></IconButton>}
      </header>
      <div className="bench-tabs">
        <Tabs
          label={t("工作台", "Workbench")}
          value={id}
          tabs={tabs.map((tab) => ({ id: tab.id, label: tab.name(mode) }))}
          onChange={openWorkbench}
        />
      </div>
      <div className="bench-body scroll" ref={body}>
        <BenchScroll value={body}>
          <TabPanel key={place} id={id} className={`bench-panel bench-${id}`}>
            {session && <Panel />}
          </TabPanel>
        </BenchScroll>
      </div>
    </>
  );
}
