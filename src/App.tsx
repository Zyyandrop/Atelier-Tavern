import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ensureSeedData } from "./db/seed";
import { Welcome } from "./features/settings";
import { Shell } from "./features/shell/Shell";
import { realityOf } from "./looks/reality";
import { wearDown } from "./looks/wear";
import { startAutopilotService } from "./state/autopilot";
import { reloadAll, syncSystemBars } from "./state/data";
import { listenForBack, restoreSide } from "./state/navigation";
import { selectReading, selectSettings } from "./state/selectors";
import { errorText, setState, useStore } from "./state/store";
import { Button, QuestionHost, usePresence, useUiLanguage } from "./ui";
import { keepFlowing } from "./ui/flow";
import { keepInSight } from "./ui/sight";

/** Puts the look, the light and the reading settings on the root element, where the styles find them. */
function useAppearance(known: boolean): void {
  const { theme, uiStyle, uiMode, energySaving, realism } = useStore(selectSettings);
  const reading = useStore(selectReading);
  const { language } = useUiLanguage();
  useLayoutEffect(() => {
    if (!known) return;
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.look = uiStyle;
    root.dataset.mode = uiMode;
    root.toggleAttribute("data-saving", energySaving);
    root.lang = language;
    // index.html reads this, so that the next start has the right colours at once.
    localStorage.setItem("atelier-look", `${theme} ${uiStyle}`);
    syncSystemBars();
  }, [known, theme, uiStyle, uiMode, energySaving, language]);
  const { light, wear } = realityOf(uiStyle, realism);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    if (light) style.setProperty("--real-light", String(light)); else style.removeProperty("--real-light");
    if (known) void wearDown(uiStyle, theme, light, wear);
  }, [known, uiStyle, theme, light, wear]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.proseFont = reading.readingFont;
    root.style.setProperty("--prose-size", `${reading.readingSize}px`);
    root.style.setProperty("--prose-measure", `${reading.readingWidth}em`);
  }, [reading]);
}

/** A line at the top, over open windows too. */
function Toast({ text, closing }: { text: string; closing: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.showPopover?.(), []);
  return <div ref={ref} popover="manual" className="toast" role="status" data-closing={closing || undefined}>{text}</div>;
}

function Toasts() {
  const toast = useStore((s) => s.toast);
  const last = useRef(toast);
  if (toast) last.current = toast;
  const { mounted, closing } = usePresence(toast !== null, 200);
  return mounted && last.current && <Toast key={last.current.id} text={last.current.text} closing={closing} />;
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const welcomed = useStore((s) => s.settings?.welcomeDone ?? false);
  const looked = useStore((s) => s.settings !== null);
  const [failure, setFailure] = useState("");
  const { t } = useUiLanguage();
  useAppearance(looked);

  useEffect(() => {
    restoreSide();
    ensureSeedData()
      .then(() => reloadAll())
      .then(() => setState({ ready: true }))
      .catch((err: unknown) => setFailure(errorText(err)));
    const stops = [listenForBack(), startAutopilotService(), keepFlowing(), keepInSight()];
    return () => stops.forEach((stop) => stop());
  }, []);

  if (failure || !ready) {
    return (
      <div className="boot">
        <img src="/favicon.png" alt="" />
        {failure ? (
          <>
            <p role="alert">{t("打不开本机数据：", "Can't open the data on this device: ")}{failure}</p>
            <Button kind="primary" onClick={() => location.reload()}>{t("重试", "Try again")}</Button>
          </>
        ) : (
          <p>Atelier Tavern</p>
        )}
      </div>
    );
  }
  return (
    <>
      {welcomed ? <Shell /> : <Welcome />}
      <QuestionHost />
      <Toasts />
    </>
  );
}
