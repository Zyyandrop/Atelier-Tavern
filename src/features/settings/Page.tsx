import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { closeDetail, WIDE } from "../../state/navigation";
import { IconButton, useMedia, useUiLanguage } from "../../ui";

/** A page of the settings: its title stays at the top, the way back beside it on a phone. */
export function Page({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const { t } = useUiLanguage();
  const wide = useMedia(WIDE);
  return (
    <div className="settings-scroll">
      <div className="page settings-page">
        <header className="page-bar settings-bar">
          {!wide && <IconButton label={t("返回", "Back")} onClick={closeDetail}><ArrowLeft /></IconButton>}
          <h1 className="page-title">{title}</h1>
        </header>
        <div className={className}>{children}</div>
      </div>
    </div>
  );
}
