import { useEffect, useRef, useState } from "react";
import { BookOpen, Code2, Layers, Moon, PanelLeft, Sun } from "lucide-react";
import { MODES } from "../../modes/features";
import { updateSettings } from "../../state/data";
import { hideSide, openSection } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore, type Section } from "../../state/store";
import type { UiMode } from "../../types/models";
import { IconButton, MenuButton, useUiLanguage } from "../../ui";
import { move } from "../../ui/transition";
import { SECTION_LIST } from "./sections";

const MODE_ICONS: Record<UiMode, React.ReactNode> = { simple: <BookOpen />, full: <Layers />, dev: <Code2 /> };

/** The four sections: a rail at the left of a wide screen, a bar at the foot of a phone. */
export function Nav({ onPress }: { onPress: (section: Section | null) => void }) {
  const section = useStore((s) => s.section);
  const sideHidden = useStore((s) => s.sideHidden);
  const { theme, uiMode } = useStore(selectSettings);
  const { t } = useUiLanguage();
  const at = SECTION_LIST.findIndex((s) => s.id === section);
  const before = useRef(at);
  const [way, setWay] = useState<"on" | "back">("on");
  useEffect(() => {
    if (at !== before.current) setWay(at > before.current ? "on" : "back");
    before.current = at;
  }, [at]);
  const lift = () => onPress(null);

  return (
    <nav className="nav" aria-label={t("主导航", "Main")} data-way={way} style={{ "--at": at } as React.CSSProperties}>
      <img className="nav-brand" src="/favicon.png" alt="Atelier Tavern" width={36} height={36} />
      <div className="nav-items">
        <span className="nav-mark" aria-hidden />
        {SECTION_LIST.map((s) => (
          <button
            key={s.id}
            type="button"
            className="nav-item"
            aria-current={s.id === section ? "page" : undefined}
            onPointerDown={() => onPress(s.id)}
            onPointerUp={lift}
            onPointerLeave={lift}
            onPointerCancel={lift}
            onClick={() => openSection(s.id)}
          >
            {s.icon}
            <span>{s.name()}</span>
            <span className="nav-word only-1999" aria-hidden>{s.word()}</span>
          </button>
        ))}
      </div>
      <div className="nav-tools">
        <MenuButton
          label={t("界面模式", "Mode")}
          icon={MODE_ICONS[uiMode]}
          items={MODES.map((mode) => ({
            label: mode.name(),
            help: mode.about(),
            icon: MODE_ICONS[mode.id],
            checked: mode.id === uiMode,
            onSelect: () => void updateSettings({ uiMode: mode.id }),
          }))}
        />
        <IconButton
          label={theme === "dark" ? t("换成浅色", "Switch to light") : t("换成深色", "Switch to dark")}
          onClick={() => move("look", () => void updateSettings({ theme: theme === "dark" ? "light" : "dark" }))}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
        </IconButton>
        <IconButton
          label={sideHidden ? t("显示列表", "Show the list") : t("收起列表", "Hide the list")}
          onClick={() => hideSide(!sideHidden)}
        >
          <PanelLeft />
        </IconButton>
      </div>
    </nav>
  );
}
