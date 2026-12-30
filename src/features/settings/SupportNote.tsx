import { useState } from "react";
import { LOOKS } from "../../looks";
import { updateSettings } from "../../state/data";
import { WAYS_TO_PAY } from "../../support";
import type { UiStyle } from "../../types/models";
import { Button, Sheet, useUiLanguage } from "../../ui";

/** Asks for a coffee when 1999 or 2077 has been put on. The look is already there: this is a question, not a gate. */
export function SupportNote({ look, open, onClose }: { look: UiStyle; open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const [asked, setAsked] = useState(false);
  const name = LOOKS.find((one) => one.id === look)?.name();
  const close = () => { onClose(); setAsked(false); };
  const never = () => { close(); void updateSettings({ supportNoteOff: true }); };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={t("请作者喝杯咖啡？", "Buy the author a coffee?")}
      size="small"
      className="sheet-question support-note"
      footer={
        <>
          <Button onClick={close}>{asked ? t("好", "OK") : t("免费使用", "Use it for free")}</Button>
          {!asked && <Button kind="primary" onClick={() => setAsked(true)}>{t("支持作者", "Support the author")}</Button>}
        </>
      }
    >
      <div className="sheet-text">
        {!asked ? (
          <p>{t(`${name} 已经换上了，一直免费。如果你喜欢它，可以请作者喝杯咖啡，不请也完全一样用。`, `${name} is on, and it stays free. If you like it, you can buy the author a coffee. Nothing changes if you don't.`)}</p>
        ) : WAYS_TO_PAY.length === 0 ? (
          <p>{t("谢谢你的心意。支持入口还在准备，开放以后会出现在这里。", "Thank you. The way to do it is still being prepared, and it will be here.")}</p>
        ) : (
          <>
            <p>{t("谢谢你。选一个方便的方式：", "Thank you. Pick what suits you:")}</p>
            <div className="support-ways">
              {WAYS_TO_PAY.map((way) => way.kind === "link"
                ? <a key={way.name} className="btn btn-normal" href={way.url} target="_blank" rel="noopener noreferrer">{way.name}</a>
                : <figure key={way.name}><img src={way.image} alt={way.name} width={200} height={200} /><figcaption>{way.name}</figcaption></figure>)}
            </div>
          </>
        )}
      </div>
      <Button kind="plain" size="small" className="support-never" onClick={never}>{t("以后不再问", "Don't ask again")}</Button>
    </Sheet>
  );
}
