import { useEffect, useState } from "react";
import { FileInput } from "lucide-react";
import { importFiles } from "../../state/library";
import { useUiLanguage } from "../../ui";

/** Files dropped anywhere on the app are imported, unless a part of the page has a use of its own for them. */
export function DropZone() {
  const { t } = useUiLanguage();
  const [over, setOver] = useState(false);
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const busy = () => document.querySelector("dialog[open]") !== null;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      const taken = e.defaultPrevented;
      // Without this the browser would leave the app and open the file.
      e.preventDefault();
      setOver(!taken && !busy());
      // There is no event for a drag that ends outside of the window.
      clearTimeout(idle);
      idle = setTimeout(() => setOver(false), 250);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      const taken = e.defaultPrevented;
      e.preventDefault();
      setOver(false);
      if (!taken && !busy() && e.dataTransfer?.files.length) void importFiles(Array.from(e.dataTransfer.files));
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    return () => {
      clearTimeout(idle);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);
  if (!over) return null;
  return (
    <div className="drop-zone" role="status">
      <div className="drop-zone-text">
        <FileInput aria-hidden />
        <p className="empty-title">{t("松手就放进来", "Let go to bring it in")}</p>
        <p className="field-help">{t("角色卡、预设、正则、世界书都可以", "Cards, presets, scripts and lorebooks")}</p>
      </div>
    </div>
  );
}
