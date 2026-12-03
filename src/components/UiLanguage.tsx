import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

type UiLanguage = "zh-CN" | "en";
const storageKey = "atelier-ui-language";
const UiLanguageContext = createContext<{
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => void;
}>({
  language: "zh-CN",
  setLanguage: () => undefined,
});

export function UiLanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<UiLanguage>(() => {
    try { return localStorage.getItem(storageKey) === "en" ? "en" : "zh-CN"; }
    catch { return "zh-CN"; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(storageKey, language); } catch { /* Storage is optional. */ }
  }, [language]);
  return <UiLanguageContext.Provider value={{ language, setLanguage }}>{children}</UiLanguageContext.Provider>;
}

export function useUiLanguage() {
  const { language, setLanguage } = useContext(UiLanguageContext);
  return { language, setLanguage, t: (zh: string, en: string) => language === "en" ? en : zh };
}
