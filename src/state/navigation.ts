import { useEffect, useRef } from "react";
import { exitNativeApp } from "../engine/platform-http";
import { tr } from "../ui/language";
import { move } from "../ui/transition";
import {
  getState,
  notify,
  setState,
  withDetail,
  type Dialog,
  type Section,
  type SettingsTab,
  type WorkbenchTab,
} from "./store";

/** From this width on, list, room and workbench stand side by side. */
export const WIDE = "(min-width: 1024px)";
export const isWide = (): boolean => window.matchMedia(WIDE).matches;

export const SECTIONS: readonly Section[] = ["chat", "discover", "studio", "settings"];

/** To a section, as it was left. Asking for the open one goes back to its list. */
export function openSection(section: Section): void {
  const now = getState();
  if (now.section === section) {
    if (now.detail[section] && !isWide()) closeDetail();
    return setState({ dialog: null });
  }
  const forward = SECTIONS.indexOf(section) > SECTIONS.indexOf(now.section);
  void move("section", () => setState({ section, dialog: null }), forward);
}

/** Opens the page behind the list of a section. */
export function openDetail(section: Section, change: () => void = () => {}): Promise<void> {
  const now = getState();
  return move(now.section === section ? "open" : "section", () => {
    change();
    setState((s) => ({ section, dialog: null, detail: withDetail(s, section, true) }));
  });
}

export function closeDetail(): void {
  void move("close", () => setState((s) => ({ detail: withDetail(s, s.section, false) })), false);
}

export const openSettings = (tab?: SettingsTab): Promise<void> =>
  openDetail("settings", () => tab && setState({ settingsTab: tab }));

export const openStudio = (cardId: string | null): Promise<void> =>
  openDetail("studio", () => setState({ studioCardId: cardId }));

export const openDialog = (dialog: Dialog): void => setState({ dialog });
export const closeDialog = (): void => setState({ dialog: null });

export const openWorkbench = (tab?: WorkbenchTab): void => {
  const show = () => setState((s) => ({ workbenchOpen: true, workbenchTab: tab ?? s.workbenchTab }));
  if (getState().workbenchOpen) show();
  else void move("bench", show);
};
export const closeWorkbench = (): Promise<void> =>
  move("bench", () => setState({ workbenchOpen: false }), false);

export const showChatList = (): Promise<void> =>
  move("close", () => setState((s) => ({ section: "chat", detail: withDetail(s, "chat", false) })), false);

const SIDE_KEY = "atelier-side-hidden";
export function hideSide(sideHidden: boolean): void {
  localStorage.setItem(SIDE_KEY, sideHidden ? "1" : "");
  setState({ sideHidden });
}
export const restoreSide = (): void => setState({ sideHidden: Boolean(localStorage.getItem(SIDE_KEY)) });

const layers: Array<() => void> = [];

/** While `active`, going back closes this layer before anything under it. */
export function useBackLayer(active: boolean, close: () => void): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!active) return;
    const layer = () => latest.current();
    layers.push(layer);
    return () => void layers.splice(layers.indexOf(layer), 1);
  }, [active]);
}

let lastBack = 0;

/** One step back. False when there is nothing left to leave. */
export function goBack(): boolean {
  const top = layers.at(-1);
  const now = getState();
  if (top) top();
  else if (now.workbenchOpen && !isWide()) void closeWorkbench();
  else if (now.detail[now.section] && !isWide()) closeDetail();
  else if (now.section !== "chat") openSection("chat");
  else return false;
  return true;
}

/** Listens to the back key of Android and to Escape. */
export function listenForBack(): () => void {
  const onAndroidBack = () => {
    if (goBack()) return;
    const now = Date.now();
    if (now - lastBack < 2200) void exitNativeApp();
    else notify(tr("再滑一次返回桌面", "Go back once more to leave"));
    lastBack = now;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    layers.at(-1)?.();
  };
  window.addEventListener("atelier-android-back", onAndroidBack);
  window.addEventListener("keydown", onKey);
  return () => {
    window.removeEventListener("atelier-android-back", onAndroidBack);
    window.removeEventListener("keydown", onKey);
  };
}
