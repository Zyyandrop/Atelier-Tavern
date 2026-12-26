import { useSyncExternalStore } from "react";

export type UiLanguage = "zh-CN" | "en";
const STORAGE_KEY = "atelier-ui-language";

function read(): UiLanguage {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh-CN";
  } catch {
    return "zh-CN";
  }
}

let language: UiLanguage = typeof localStorage === "undefined" ? "zh-CN" : read();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = language;

export const getLanguage = (): UiLanguage => language;

export function setLanguage(next: UiLanguage): void {
  language = next;
  document.documentElement.lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage is optional: the choice then lasts until the app closes.
  }
  listeners.forEach((listener) => listener());
}

/** The text in the language of the interface. For code outside of components. */
export const tr = (zh: string, en: string): string => (language === "en" ? en : zh);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useUiLanguage() {
  const current = useSyncExternalStore(subscribe, () => language);
  return { language: current, setLanguage, t: tr };
}
