import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { importFromUrl } from "../../state/library";
import { Button, TextInput, useUiLanguage } from "../../ui";

/** Takes a card from an address. The sites it can come from are one tap away. */
export function LinkImport() {
  const { t } = useUiLanguage();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!url.trim() || busy) return;
    setBusy(true);
    try {
      // Goes on to the chat. When it fails, the link stays to be corrected.
      await importFromUrl(url.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="discover-link"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <p className="field-help">
        {t("在原站看到喜欢的卡，把它的链接贴到这里。", "Found a card on its site? Paste its link here.")}
      </p>
      <div className="discover-link-row">
        <TextInput
          inputMode="url"
          aria-label={t("卡片链接", "Link to a card")}
          placeholder="https://"
          value={url}
          onChange={setUrl}
        />
        <Button type="submit" busy={busy} disabled={!url.trim()}>{t("导入", "Import")}</Button>
      </div>
      <p className="discover-sites">
        {[["Chub.ai", "https://chub.ai/search"], ["WyvernChat", "https://app.wyvern.chat/"]].map(([name, href]) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer">
            {name}<ArrowUpRight aria-hidden />
          </a>
        ))}
      </p>
    </form>
  );
}
