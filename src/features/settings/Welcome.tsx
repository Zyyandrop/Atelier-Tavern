import { Suspense } from "react";
import { sceneryOf } from "../../looks";
import { updateSettings } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { setState, useStore } from "../../state/store";
import { Button, Section, useUiLanguage } from "../../ui";
import { move } from "../../ui/transition";
import { LanguageChoice, LookChoice, ModeChoice } from "./LookPage";

/** The first start. The page wears the look that is chosen, so every choice shows at once. */
export function Welcome() {
  const { t } = useUiLanguage();
  const settings = useStore(selectSettings);
  const { uiStyle, theme } = settings;
  const { Backdrop, Scene, still } = sceneryOf(settings);
  // Whoever has written before comes from version 3.
  const returning = useStore((s) => s.sessions.length > 0 || s.apiPresets.some((p) => p.apiKey.trim()));
  const begin = () =>
    void move("open", () => {
      setState({ section: "chat" });
      void updateSettings({ welcomeDone: true });
    });
  return (
    <main className="welcome" data-sample={uiStyle}>
      {(Backdrop || still) && (
        <div className="welcome-view" aria-hidden>
          <Suspense>
            <div className="backdrop">{Backdrop && <Backdrop theme={theme} light={0} wear={0} />}</div>
            {Scene && <div className="stage"><Scene section="chat" theme={theme} pressed={null} light={0} wear={0} mirror={0} /></div>}
          </Suspense>
        </div>
      )}
      <div className="welcome-page">
        <header className="welcome-head">
          <span className="welcome-scene only-1999" aria-hidden />
          <img src="/favicon.png" alt="" width={52} height={52} />
          <h1 className="welcome-title">{returning ? t("欢迎回来", "Welcome back") : t("欢迎来到酒馆", "Welcome to the tavern")}</h1>
          <span className="printed-word only-1999" aria-hidden>WELCOME</span>
          <p className="welcome-lead">
            {returning
              ? t("界面是新的，你的角色和对话都在，什么都没有拿掉。", "The interface is new. Your characters and chats are all here, and nothing was removed.")
              : t("选一个角色，一起写故事。先挑个喜欢的样子。", "Pick a character and write a story together. First, make it look the way you like.")}
          </p>
        </header>
        <div className="welcome-choices">
          <div>
            <Section title={t("语言", "Language")}><LanguageChoice /></Section>
            <Section className="mode-lever" title={t("看到多少", "How much to show")}><ModeChoice /></Section>
          </div>
          <Section title={t("样子", "The look")}><LookChoice /></Section>
        </div>
      </div>
      <footer className="welcome-foot">
        <p className="field-help">{t("这些以后都能在设置里改。", "You can change all of this later in the settings.")}</p>
        <Button kind="primary" size="large" onClick={begin}>{t("开始", "Begin")}</Button>
      </footer>
    </main>
  );
}
