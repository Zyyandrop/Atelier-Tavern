import { Suspense, useLayoutEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { sceneryOf } from "../../looks";
import { Cinema } from "../../looks/Cinema";
import { realityOf } from "../../looks/reality";
import { syncSystemBars } from "../../state/data";
import { WIDE } from "../../state/navigation";
import { selectSettings } from "../../state/selectors";
import { useStore, type Section } from "../../state/store";
import { cx, useMedia } from "../../ui";
import { Room } from "../chat";
import { DiscoverMain, DiscoverSide } from "../discover";
import { LibraryDialogs, LibrarySide } from "../library";
import { ModelsSheet } from "../models";
import { RegexPermission } from "../regex";
import { SettingsMain, SettingsSide } from "../settings";
import { StudioMain, StudioSide } from "../studio";
import { Workbench } from "../workbench";
import { Nav } from "./Nav";
import "./shell.css";

/**
 * Every section has a list and a page. Side by side on a wide screen; one after
 * the other on a phone. `first` is what a phone shows before anything is chosen.
 */
const VIEWS: Record<Section, { Side: () => ReactNode; Main: () => ReactNode; first: "side" | "main" }> = {
  chat: { Side: LibrarySide, Main: Room, first: "side" },
  discover: { Side: DiscoverSide, Main: DiscoverMain, first: "main" },
  studio: { Side: StudioSide, Main: StudioMain, first: "side" },
  settings: { Side: SettingsSide, Main: SettingsMain, first: "side" },
};

export function Shell() {
  const section = useStore((s) => s.section);
  const detail = useStore((s) => s.detail[s.section]);
  const sideHidden = useStore((s) => s.sideHidden);
  const benchOpen = useStore((s) => s.workbenchOpen && s.section === "chat" && s.activeSessionId !== null);
  const settings = useStore(selectSettings);
  const { theme } = settings;
  const [pressed, setPressed] = useState<Section | null>(null);
  const wide = useMedia(WIDE);
  const root = useRef<HTMLDivElement>(null);
  const { Side, Main, first } = VIEWS[section];
  const { Scene, Backdrop, still } = sceneryOf(settings);
  const real = realityOf(settings.uiStyle, settings.realism);

  // On a phone one of the two is there. A page chosen from the list covers it.
  const page = wide || detail || first === "main";
  const side = wide ? !sideHidden : !detail && first === "side";
  const benchAlone = benchOpen && !wide;
  const top = !wide && !detail && !benchAlone;

  // The scene goes up with what is scrolled under it. On a wide screen that is the list alone.
  const under = wide ? ".side .stage-scroll" : ".stage-scroll";
  const setScrolled = (top: number) => root.current?.style.setProperty("--scrolled", `${top}px`);
  const onScroll = (e: UIEvent) => {
    const area = e.target as HTMLElement;
    if (area.matches(under)) setScrolled(area.scrollTop);
  };
  // Another list begins where it stands. Nobody scrolled it there.
  useLayoutEffect(syncSystemBars, [section, top, benchAlone]);
  useLayoutEffect(() => setScrolled(root.current?.querySelector(under)?.scrollTop ?? 0), [section, page, side, under]);

  return (
    <div
      ref={root}
      className={cx("shell", wide ? "is-wide" : "is-narrow", top && "is-top")}
      data-section={section}
      data-bench={benchOpen || undefined}
      onScrollCapture={onScroll}
    >
      {(Backdrop || still) && (
        <div className="backdrop" aria-hidden>
          {Backdrop && <Suspense><Backdrop theme={theme} {...real} /></Suspense>}
        </div>
      )}
      {real.light > 0 && <Cinema look={settings.uiStyle} theme={theme} light={real.light} />}
      {(wide || top) && <Nav onPress={setPressed} />}
      {Scene && (wide ? side : top) && (
        <div className="stage" aria-hidden>
          <Suspense>
            <Scene section={section} theme={theme} pressed={pressed} {...real} />
          </Suspense>
        </div>
      )}
      {side && !benchAlone && <aside className="side" key={`side-${section}`}><Side /></aside>}
      {page && !benchAlone && <main className="main" key={section}><Main /></main>}
      {benchOpen && <aside className="bench"><Workbench /></aside>}
      <ModelsSheet />
      <LibraryDialogs />
      <RegexPermission />
    </div>
  );
}
